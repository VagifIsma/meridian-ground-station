# Meridian · Ground Station

A reconstruction of a student ground-station concept, based on a description of its functionality. This implementation uses a new wire format, a Rust telemetry receiver and an offline Three.js console. It contains no original mission data, radio firmware or flight-control logic.

![Rocket simulation](docs/rocket.png)

## Start on Windows

Open **Launch.cmd** in the project directory. A GitHub checkout or source ZIP requires Rust and a linker for the build described below. If a portable executable is already beside the launcher, it runs directly. The simulation runs locally at [127.0.0.1:8765](http://127.0.0.1:8765). Keep its terminal open and use Ctrl+C to stop the server. If the browser opens before the process starts, refresh once. The Windows build is unsigned. No installer or admin rights are required.

## Build from source

Use a recent stable Rust compiler (1.82 or newer) and an appropriate platform linker. The project embeds its UI assets at compile time. Rebuild after changing anything under web/.

~~~sh
cargo build --release --offline
cargo run --release --offline -- --sim
~~~

Open the local URL above in a WebGL-capable browser. No external API or Internet connection is required. The executable runs in the foreground.

## Explore the console

- **Rocket** shows a synthetic suborbital arc up to 28 km. **Satellite** shows a simplified 190-second segment of an overhead pass at about 415 km. Each scenario repeats. Switching scenarios or restarting clears the current session, including its CSV buffer.
- **Follow** centers the vehicle. Drag to rotate and scroll to zoom. **Trajectory** shows the recorded path relative to the origin and a vertical projection onto the ground plane. The vehicle is enlarged for visibility. The background is illustrative. Rocket orientation comes from successive positions, satellite orientation is illustrative.
- **1× / 4× / 12×** change simulated time. Two local UDP sockets receive samples roughly ten times per second per link. The browser polls roughly five times per second and charts the last 300 selected samples.
- **Drop** on the primary channel simulates a failure. The selector switches after 750 ms without a valid primary packet. Drop both channels to see the last-known-values warning, then use **Restore**. The primary takes priority once it catches up. Up to 256 recent standby packets are buffered to bridge the timeout. Packets missing from both channels cannot be reconstructed.
- **Export CSV** downloads up to 18,000 selected samples in memory. Export before restarting or closing. The event log belongs to the current browser tab. Signal values in simulation are synthetic.

![Satellite simulation](docs/satellite.png)

## Connect a local receiver

Start one of these modes instead of the simulator. The station only receives data. No command is transmitted to the vehicle.

~~~sh
meridian-station.exe --live
meridian-station.exe --live-rocket
~~~

The first mode shows a satellite. The second shows a rocket. An external radio decoder or serial bridge on the same machine must send **one ASCII CSV record per UDP datagram** to 127.0.0.1 on port 46101 (primary) or 46102 (backup). Both links must use the same increasing sequence numbers, time base and payload. The signal measurement can differ. The receiver accepts one source vehicle per session and does not authenticate local senders.

~~~text
seq,time_s,east_m,north_m,alt_m,vertical_mps,battery_pct,temp_c,rssi_dbm
1,0.1,220,111,410000,3,80,12,-65
~~~

Send the numeric line only, without the header. Use a constant local reference point and consistent altitude datum. East and north are planar offsets, not longitude and latitude. Supply positive vertical speed for ascent. Sequence numbers are unsigned 32-bit integers. Restart the process if the sender resets its counter. A source should send at least several packets per second to avoid timeout. Each datagram must be shorter than 512 bytes. Duplicate, backward, invalid and non-finite readings are rejected. CSV exports append the selected link name.

For a quick loopback check, start the station with --live, then run this example in a separate Python session.

~~~python
import socket
import time

with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sender:
    for n in range(1, 201):
        for port in (46101, 46102):
            if port == 46101 and 50 <= n < 120:
                continue
            row = f"{n},{n/10},{n*700},111,410000,0,80,12,-65"
            sender.sendto(row.encode("ascii"), ("127.0.0.1", port))
        time.sleep(0.1)
~~~

The local HTTP endpoints expose /api for recent state, /history for the current buffer, and /telemetry.csv for export. The simulator controls are disabled in external-input modes. Only loopback addresses are used. The simulated links share a computer and do not provide physical radio redundancy.

## Scope and credits

The models are visual demonstrations. This reconstruction has been exercised with synthetic UDP senders only. Real equipment requires a verified protocol adapter and separate validation. The application is unsuitable for operational flight decisions.

Original code is covered by [MIT](LICENSE). The bundled [Three.js](https://github.com/mrdoob/three.js) 0.160.1 module retains its [MIT notice](web/vendor/LICENSE-three.txt).
