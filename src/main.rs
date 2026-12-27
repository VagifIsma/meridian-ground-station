mod telemetry;
use std::{
    io::{self, Read, Write},
    net::{TcpListener, TcpStream},
    sync::{mpsc, Arc, Mutex},
    thread,
    time::Duration,
};
use telemetry::Station;
const ADDR: &str = "127.0.0.1:8765";

fn serve(mut stream: TcpStream, shared: &Mutex<Station>) -> io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(2)))?;
    stream.set_write_timeout(Some(Duration::from_secs(3)))?;
    let mut buf = [0; 8192];
    let mut len = 0;
    while len < buf.len() {
        let n = stream.read(&mut buf[len..])?;
        if n == 0 {
            return Ok(());
        }
        len += n;
        if buf[..len].windows(4).any(|s| s == b"\r\n\r\n") {
            break;
        }
    }
    let req = String::from_utf8_lossy(&buf[..len]);
    let mut lines = req.lines();
    let mut first = lines.next().unwrap_or("").split_whitespace();
    let method = first.next().unwrap_or("");
    let url = first.next().unwrap_or("");
    let headers: Vec<_> = lines
        .take_while(|l| !l.is_empty())
        .filter_map(|l| l.split_once(':'))
        .collect();
    let header = |key: &str| {
        headers
            .iter()
            .find(|(k, _)| k.eq_ignore_ascii_case(key))
            .map_or("", |(_, v)| v.trim())
    };
    if header("Host") != ADDR && header("Host") != "localhost:8765" {
        return Ok(());
    }
    let mut status = "200 OK";
    let mut extra = "";
    let dynamic;
    let (mime, body): (&str, &[u8]) = match (method, url) {
        ("GET", "/") => (
            "text/html; charset=utf-8",
            include_bytes!("../web/index.html"),
        ),
        ("GET", "/ui.css") => ("text/css", include_bytes!("../web/ui.css")),
        ("GET", "/app.js") => ("text/javascript", include_bytes!("../web/app.js")),
        ("GET", "/scene.js") => ("text/javascript", include_bytes!("../web/scene.js")),
        ("GET", "/vendor/three.js") => {
            ("text/javascript", include_bytes!("../web/vendor/three.js"))
        }
        ("GET", "/api" | "/history") => {
            dynamic = shared.lock().unwrap().snapshot(url == "/history");
            ("application/json", dynamic.as_bytes())
        }
        ("GET", "/telemetry.csv") => {
            dynamic = shared.lock().unwrap().csv();
            extra = "Content-Disposition: attachment; filename=meridian.csv\r\n";
            ("text/csv", dynamic.as_bytes())
        }
        ("POST", path)
            if path.starts_with("/sim/")
                && header("X-Meridian") == "console"
                && header("Origin") == format!("http://{}", header("Host")) =>
        {
            if !shared.lock().unwrap().command(&path[5..]) {
                status = "403 Forbidden"
            }
            ("text/plain", b"")
        }
        _ => {
            status = "404 Not Found";
            ("text/plain", b"Not found")
        }
    };
    write!(stream,"HTTP/1.1 {status}\r\nContent-Type: {mime}\r\nContent-Length: {}\r\n{extra}Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'\r\nConnection: close\r\n\r\n",body.len())?;
    stream.write_all(body)
}
fn main() -> io::Result<()> {
    let (sim, satellite) = match std::env::args().nth(1).as_deref() {
        None | Some("--sim") => (true, false),
        Some("--live") => (false, true),
        Some("--live-rocket") => (false, false),
        _ => {
            eprintln!("Usage: meridian-station [--sim | --live | --live-rocket]");
            std::process::exit(2)
        }
    };
    let listener = TcpListener::bind(ADDR)?;
    let station = Arc::new(Mutex::new(Station::new(sim, satellite)));
    telemetry::start(station.clone())?;
    println!(
        "Meridian  |  {}  |  http://{ADDR}  |  Ctrl+C to exit",
        if sim {
            "Simulation"
        } else {
            "Local UDP 46101 + 46102"
        }
    );
    let (tx, rx) = mpsc::sync_channel::<TcpStream>(16);
    let rx = Arc::new(Mutex::new(rx));
    for _ in 0..4 {
        let queue = rx.clone();
        let state = station.clone();
        thread::spawn(move || loop {
            let next = queue.lock().unwrap().recv();
            match next {
                Ok(client) => {
                    let _ = serve(client, &state);
                }
                Err(_) => break,
            }
        });
    }
    for client in listener.incoming().flatten() {
        let _ = tx.try_send(client);
    }
    Ok(())
}
