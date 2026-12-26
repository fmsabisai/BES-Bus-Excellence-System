# Hardware

Both programs are written for PlatformIO and compile without errors. **Neither has run on a real board yet.** Pins come from the usual published wiring of these boards; compare them with the paper that came with yours before you connect anything.

## Bus tracker

| Part | Job |
|---|---|
| LILYGO T-A7670E (ESP32, 4G with 2G fallback, GPS) | Computer, network and position |
| MPU-6050 module | Feels movement and impact, up to 16 g |
| 12 V to 5 V automotive converter, at least 3 A, with 1 A fuse | Power from the bus. Must survive 24 V buses and voltage spikes |
| 18650 battery with protection | Keeps working when a crash cuts the power |
| Red button, green button, buzzer, LED with resistor | Emergency, OK, sound, status |
| 4G antenna, active GPS antenna | GPS antenna under the windscreen with a view of the sky |
| Closed metal-screwed box | Fixed to the chassis, not to a panel or with tape |

| Signal | ESP32 pin |
|---|---|
| MPU-6050 SDA, SCL | 21, 22 |
| Emergency button to GND (hold 2 s) | 32 |
| OK button to GND | 33 |
| Buzzer through a transistor, LED | 19, 18 |

**First use:** park on level ground, hold OK for 5 seconds until it beeps. The tracker learns which way is up. Until then the LED blinks fast and crash detection is off.

**Signal:** ask MTC or Telecom Namibia which 4G bands they use on your roads and check that the modem supports them. Positions are kept for more than 6 hours of driving without signal and sent later. An alarm also waits for signal, so on roads without coverage it arrives late. For those roads look at a satellite messenger.

**Tuning:** the limits in `firmware/tracker/src/crash.h` are starting values from the literature and calculation. One published phone study found about 10 false alarms an hour with a single simple limit, which is why BES needs several signs at once ([ICCS 2021](https://www.iccs-meeting.org/archive/iccs2021/papers/127470294.pdf)). Record at least 1 000 km on tar and gravel, and count false alarms, before families get messages from it. For a product, use a sensor with a wider range (100 g or more), because a severe crash goes past 16 g.

## Kiosk

| Part | Job |
|---|---|
| ESP32-8048S070C (ESP32-S3, 7 inch, 800 x 480, touch) | Screen and computer |
| 58 mm serial thermal printer with paper sensor, 9600 baud, with its own 5 to 9 V supply of at least 2 A | Slip with code and QR |
| 4G router with Wi-Fi | Internet |
| 12 V battery backup or small UPS | Works through short power cuts |
| Steel cabinet, 4 mm safety glass, lock, bolts to the floor, air vents | A mall is indoors, an open market is hot and dusty |

| Signal | ESP32-S3 pin |
|---|---|
| Printer RX (from the board) | 17 |
| Printer TX (to the board, through a level shifter if it is 5 V) | 18 |

The kiosk takes **no cash and no card**. People pay on their own phone, by bank or wallet, or at a BES desk. This keeps the first kiosk cheap and gives thieves nothing to steal. Place it where a desk or guard is near. A card machine would need a bank's certified terminal beside the kiosk; card details must never pass through the ESP32.

Details of one person are cleared after 90 seconds without a touch.

**An easier first kiosk:** a tablet in a locked frame, opening `https://your-server/kiosk.html?full&town=windhoek`. It shows the QR code on the screen and people also get an SMS. The page does not control a printer.

## Build and load

1. Office > Devices > Add a device. Copy the ID and key.
2. In `firmware/tracker/src` or `firmware/kiosk/src`, copy `config.example.h` to `config.h` and fill it in. Never share this file.
3. Install [PlatformIO](https://platformio.org), keep this folder at a short path on Windows (long paths stop the compiler), connect the board and run `pio run -t upload` in the `tracker` or `kiosk` folder.

If a device is lost or stolen, remove it in Office > Devices. Its key stops working at once.
