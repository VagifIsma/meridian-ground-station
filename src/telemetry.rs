use std::{
    collections::VecDeque,
    fmt::Write,
    io,
    net::UdpSocket,
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant},
};

const TIMEOUT: Duration = Duration::from_millis(750);
const CAP: usize = 18000;
const PORTS: [u16; 2] = [46101, 46102];
#[derive(Clone, Copy)]
struct Sample {
    seq: u32,
    values: [f64; 8],
}
impl Sample {
    fn decode(s: &str) -> Option<Self> {
        let mut parts = s.trim().split(',');
        let seq = parts.next()?.parse().ok()?;
        let mut values = [0.; 8];
        for (v, (lo, hi)) in values.iter_mut().zip([
            (0., 1e8),
            (-1e7, 1e7),
            (-1e7, 1e7),
            (-1000., 1e8),
            (-1e5, 1e5),
            (0., 100.),
            (-273.15, 5000.),
            (-200., 0.),
        ]) {
            *v = parts.next()?.parse().ok()?;
            if !(lo..=hi).contains(v) {
                return None;
            }
        }
        if parts.next().is_some() {
            return None;
        }
        Some(Self { seq, values })
    }
    fn row(&self) -> String {
        let mut s = self.seq.to_string();
        for v in self.values {
            write!(s, ",{}", v).unwrap();
        }
        s
    }
}
#[derive(Default)]
struct Link {
    last: Option<(Instant, Sample)>,
    pending: VecDeque<Sample>,
    count: u64,
    invalid: u64,
    muted: bool,
}
impl Link {
    fn fresh(&self) -> bool {
        self.last.is_some_and(|(t, _)| t.elapsed() < TIMEOUT)
    }
    fn accept(&mut self, bytes: &[u8]) {
        if let Some(s) = std::str::from_utf8(bytes).ok().and_then(Sample::decode) {
            if self
                .last
                .is_none_or(|(_, old)| s.seq > old.seq && s.values[0] >= old.values[0])
            {
                self.last = Some((Instant::now(), s));
                // Keep recent standby frames while the selected link times out.
                if self.pending.len() == 256 {
                    self.pending.pop_front();
                }
                self.pending.push_back(s);
                self.count += 1;
                return;
            }
        }
        self.invalid += 1;
    }
}

pub struct Station {
    pub sim: bool,
    satellite: bool,
    links: [Link; 2],
    active: Option<usize>,
    history: VecDeque<(usize, Sample)>,
    speed: u32,
    epoch: u64,
    seq: u32,
    elapsed: f64,
    switches: u64,
    previous: Option<usize>,
    missed: u64,
}
impl Station {
    pub fn new(sim: bool, satellite: bool) -> Self {
        Self {
            sim,
            links: Default::default(),
            active: None,
            history: VecDeque::new(),
            satellite,
            speed: 1,
            epoch: std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64,
            seq: 0,
            elapsed: 0.,
            switches: 0,
            previous: None,
            missed: 0,
        }
    }
    fn update(&mut self) {
        let newest = self.history.back().map(|(_, s)| *s);
        self.active = self.links.iter().position(|l| {
            l.fresh()
                && l.last.is_some_and(|(_, s)| {
                    newest.is_none_or(|p| s.seq >= p.seq && s.values[0] >= p.values[0])
                })
        });
        let Some(idx) = self.active else { return };
        if self.previous.is_some_and(|last| last != idx) {
            self.switches += 1
        }
        self.previous = Some(idx);
        while let Some(sample) = self.links[idx].pending.pop_front() {
            if let Some((_, prev)) = self.history.back() {
                if sample.seq <= prev.seq || sample.values[0] < prev.values[0] {
                    continue;
                }
                self.missed += (sample.seq - prev.seq - 1) as u64;
            }
            if self.history.len() == CAP {
                self.history.pop_front();
            }
            self.history.push_back((idx, sample));
        }
        if let Some((_, latest)) = self.history.back() {
            let standby = &mut self.links[1 - idx].pending;
            while standby.front().is_some_and(|s| s.seq <= latest.seq) {
                standby.pop_front();
            }
        }
    }
    fn reset(&mut self) {
        let satellite = self.satellite;
        let speed = self.speed;
        let epoch = self.epoch + 1;
        *self = Self::new(true, satellite);

        self.speed = speed;
        self.epoch = epoch;
    }
    pub fn command(&mut self, cmd: &str) -> bool {
        if !self.sim {
            return false;
        }
        match cmd {
            "primary" => self.links[0].muted = !self.links[0].muted,
            "backup" => self.links[1].muted = !self.links[1].muted,
            "reset" => self.reset(),
            "satellite" | "rocket" => {
                self.satellite = cmd == "satellite";
                self.reset()
            }
            "1" | "4" | "12" => self.speed = cmd.parse().unwrap(),
            _ => return false,
        }
        true
    }
    pub fn snapshot(&self, full: bool) -> String {
        let mut s = format!(
            r#"{{"sim":{},"satellite":{},"epoch":{},"speed":{},"switches":{},"missed":{},"active":{},"links":["#,
            self.sim,
            self.satellite,
            self.epoch,
            self.speed,
            self.switches,
            self.missed,
            self.active.map_or(-1, |i| i as i32)
        );
        for (i, l) in self.links.iter().enumerate() {
            if i > 0 {
                s.push(',')
            }
            write!(
                s,
                r#"{{"up":{},"muted":{},"count":{},"invalid":{},"age":{},"rssi":{}}}"#,
                l.fresh(),
                l.muted,
                l.count,
                l.invalid,
                l.last.map_or(-1, |(t, _)| t.elapsed().as_millis() as i64),
                l.last.map_or(0., |(_, p)| p.values[7])
            )
            .unwrap();
        }
        s.push_str("],\"samples\":[");
        for (i, (idx, row)) in self
            .history
            .iter()
            .skip(
                self.history
                    .len()
                    .saturating_sub(if full { CAP } else { 300 }),
            )
            .enumerate()
        {
            if i > 0 {
                s.push(',')
            }
            write!(s, "[{},{}]", row.row(), idx).unwrap();
        }
        s.push_str("]}");
        s
    }
    pub fn csv(&self) -> String {
        let mut s = String::from(
            "seq,time_s,east_m,north_m,alt_m,vertical_mps,battery_pct,temp_c,rssi_dbm,link\n",
        );
        for (idx, row) in &self.history {
            writeln!(s, "{},{}", row.row(), ["primary", "backup"][*idx]).unwrap();
        }
        s
    }
}

// Illustrative trajectory of a payload on a sounding rocket. No flight commands.
fn simulated(seq: u32, t: f64, i: usize) -> Sample {
    let t = t.min(180.);
    let phase = std::f64::consts::PI * t / 180.;
    let h = phase.sin().max(0.);
    let alt = 28000. * h.powf(1.6);
    let vz = 28000. * 1.6 * std::f64::consts::PI / 180. * h.powf(0.6) * phase.cos();
    let east = 22000. * (1. - phase.cos());
    let north = 4500. * h * h;
    let rssi = -56. - 24. * h - 9. * (i as f64) + 2.5 * (t * 1.7).sin() + 0.7 * (seq as f64).cos();
    Sample {
        seq,
        values: [
            t,
            east,
            north,
            alt,
            vz,
            99. - t * 0.058,
            23. + 6. * (t / 17.).sin() - 8. * h,
            rssi,
        ]
        .map(|v| (v * 1000.).round() / 1000.),
    }
}
// Synthetic segment of an overhead pass. Coordinates use a flat local map.
fn pass(seq: u32, t: f64, i: usize) -> Sample {
    let dt = t - 95.;
    let east = 7100. * dt;
    let north = 2200. * dt;
    let alt = 415000. + 800. * (dt / 150.).sin();
    let distance = east.hypot(north).hypot(alt);
    let signal = -71. - 20. * (distance / 415000.).log10() - 8. * i as f64 + 0.9 * (t * 2.7).sin();
    Sample {
        seq,
        values: [
            t,
            east,
            north,
            alt,
            800. / 150. * (dt / 150.).cos(),
            88. - t * 0.014,
            14. + 6. * (t / 90.).sin(),
            signal,
        ]
        .map(|v| (v * 1000.).round() / 1000.),
    }
}
pub fn start(shared: Arc<Mutex<Station>>) -> io::Result<()> {
    let sim = shared.lock().unwrap().sim;
    let mut receivers = Vec::new();
    for port in PORTS {
        let socket = UdpSocket::bind(("127.0.0.1", if sim { 0 } else { port }))?;
        socket.set_nonblocking(true)?;
        receivers.push(socket);
    }
    let tx = if sim {
        Some(UdpSocket::bind("127.0.0.1:0")?)
    } else {
        None
    };
    thread::spawn(move || {
        let mut buf = [0; 512];
        let mut last = Instant::now() - Duration::from_secs(1);
        let mut epoch = 0;
        loop {
            {
                let mut state = shared.lock().unwrap();
                if let Some(sender) = &tx {
                    if last.elapsed() >= Duration::from_millis(100) || state.epoch != epoch {
                        if state.epoch == epoch {
                            state.elapsed += last.elapsed().as_secs_f64() * state.speed as f64;
                        }
                        if state.elapsed > 190. {
                            state.reset()
                        }
                        epoch = state.epoch;
                        last = Instant::now();
                        state.seq += 1;
                        for (i, sock) in receivers.iter().enumerate() {
                            if !state.links[i].muted {
                                let row = if state.satellite {
                                    pass(state.seq, state.elapsed, i)
                                } else {
                                    simulated(state.seq, state.elapsed, i)
                                }
                                .row();
                                let _ = sender.send_to(row.as_bytes(), sock.local_addr().unwrap());
                            }
                        }
                    }
                }
                for (i, sock) in receivers.iter().enumerate() {
                    for _ in 0..64 {
                        let Ok((n, _)) = sock.recv_from(&mut buf) else {
                            break;
                        };
                        if n == buf.len() {
                            state.links[i].invalid += 1;
                            continue;
                        }
                        state.links[i].accept(&buf[..n]);
                        state.update();
                    }
                }
                state.update();
            }
            thread::sleep(Duration::from_millis(8));
        }
    });
    Ok(())
}
