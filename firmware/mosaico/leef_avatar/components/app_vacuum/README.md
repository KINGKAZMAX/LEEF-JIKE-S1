# LEEF motion controller

Singleton task, 50 Hz, BMI270 gyro in degrees/second. AI GPIO is sampled without
registering extra button owners. On press/release it posts wake/sleep UI events.
UDP packets go only to the current Wi-Fi gateway on port 47823. This first version
requires the computer to host the Wi-Fi network; USB remains Iris management.
The desktop app returns `PAIR <32 hex characters>` to the ephemeral source port.
Subsequent packets echo that session token and an increasing sequence. This guards
against accidental/stale input, not an adversarial LAN; use a private hotspot.

Wire format: `LEEF1 token sequence held x_dps y_dps`. The desktop must release
hold after 250 ms without packets. Packets never contain paths or deletion commands.
Task owns socket and IMU for application lifetime; controller must outlive it.
No deinit is exposed. Failure to initialize leaves existing voice/UI available.
# Two-key workspace prototype

The task also owns the Interaction Module in GPIO mechanical-key mode. Three
consecutive 20 ms samples latch each press. The left key requests collection and
the right key requests reveal. Holding a key increments its counter only once.
Counters are repeated in authenticated-session LEEFKEY UDP packets to the existing
Wi-Fi gateway on port 47823. The PC companion establishes pairing and owns file
selection and persistence. Device captions describe requests, not completed saves.
The module is retried every three seconds if discovery or sampling fails.
Run hardware方案/LEEF/two_keys.py from the course workspace on the gateway PC.

