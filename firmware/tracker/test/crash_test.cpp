// PC test of crash.h with made-up movements.  zig c++ -std=c++17 crash_test.cpp -o crash_test   (or g++)
#include <cstdio>
#include <functional>
#include <random>
#include "../src/crash.h"
using namespace bes;
static int failed = 0;
struct Run { int impact = 0, roll = 0, brake = 0, bump = 0; float dv = 0, peak = 0; };

// accel(t) gives forward, side, up movement in g without gravity; tilt(t) in degrees; speed(t) in km/h (GPS, once a second)
static Run drive(float sec, std::function<Vec(float)> accel, std::function<float(float)> speed, std::function<float(float)> tilt = [](float) { return 0.f; }, float mountDeg = 0, bool gps = true) {
  CrashDetector d; std::mt19937 rng(7); std::normal_distribution<float> noise(0, 0.12f); Run r; const float M = mountDeg / 57.2958f;
  auto mount = [&](Vec a) { return Vec{a.x * cosf(M) - a.z * sinf(M), a.y, a.x * sinf(M) + a.z * cosf(M)}; }; // the box is fitted at an angle
  d.setMount(mount({0, 0, 1}));
  for (int i = 0; i < sec * 200; i++) { const float t = i / 200.f, th = tilt(t) / 57.2958f; Vec a = accel(t); a = {a.x + noise(rng), a.y + sinf(th) + noise(rng), a.z + cosf(th) + noise(rng) * 1.5f};
    auto clip = [](float x) { return fmaxf(-16.f, fminf(16.f, x)); }; a = {clip(a.x), clip(a.y), clip(a.z)}; // sensor range
    if (i % 200 == 0) d.setSpeed(speed(t), gps); switch (d.update(mount(a), (unsigned long)(t * 1000))) { case IMPACT: r.impact++; r.dv = d.dv; r.peak = d.peakG; break; case ROLLOVER: r.roll++; break; case BRAKE: r.brake++; break; case BUMP: r.bump++; break; default: break; } }
  return r;
}
static void check(const char* name, bool ok, Run r) { printf("%s  %-52s impact %d  rollover %d  brake %d  bump %d  dv %.0f km/h  peak %.1f g\n", ok ? "ok  " : "FAIL", name, r.impact, r.roll, r.brake, r.bump, r.dv, r.peak); if (!ok) failed++; }
static float pulse(float t, float at, float width, float g) { return t >= at && t < at + width ? g * sinf(3.14159f * (t - at) / width) : 0; } // half-sine

int main() {
  auto at = [](float v) { return [v](float) { return v; }; }; auto none = [](float) { return Vec{0, 0, 0}; };
  Run r = drive(600, none, at(100)); check("10 minutes on a good road", !r.impact && !r.roll && !r.brake, r);
  r = drive(600, [](float t) { return Vec{0.35f * sinf(75 * t), 0.35f * sinf(61 * t), 0.9f * sinf(88 * t)}; }, at(80)); check("10 minutes on a corrugated gravel road", !r.impact && !r.roll, r);
  r = drive(60, [](float t) { float p = pulse(fmodf(t, 5), 2, 0.05f, 6); return Vec{-p * 0.4f, 0, p}; }, at(90)); check("deep potholes at 90 km/h, 6 g upwards", !r.impact && !r.roll && r.bump > 3, r);
  r = drive(30, [](float t) { return Vec{t > 10 && t < 13.5f ? -0.75f : 0.f, 0, 0}; }, [](float t) { return t < 10 ? 95.f : t < 14 ? 95 - (t - 10) * 24 : 0.f; }); check("emergency stop from 95 km/h", !r.impact && r.brake == 1, r);
  r = drive(30, [](float t) { return Vec{pulse(t, 10, 0.12f, -14), 0, pulse(t, 10, 0.12f, 3)}; }, [](float t) { return t < 10 ? 80.f : t < 13 ? 30.f : 0.f; }); check("head-on crash, loses 38 km/h in 120 ms", r.impact == 1, r);
  r = drive(30, [](float t) { return Vec{0, pulse(t, 10, 0.13f, 9), 0}; }, [](float t) { return t < 10 ? 60.f : t < 14 ? 25.f : 0.f; }, [](float) { return 0.f; }, 35); check("hit from the side, box fitted at 35 degrees", r.impact == 1, r);
  r = drive(40, [](float t) { return Vec{pulse(t, 10, 0.13f, -9), 0, 0}; }, at(85)); check("hard knock but the bus drives on", !r.impact && r.bump >= 1, r);
  r = drive(20, [](float t) { return Vec{pulse(t, 10, 0.02f, 15), pulse(t, 10, 0.02f, 8), 0}; }, at(0)); check("someone hits the box while parked", !r.impact, r);
  r = drive(20, [](float t) { return Vec{pulse(t, 10, 0.15f, 9), 0, 0}; }, at(3)); check("rough parking against a wall at 3 km/h", !r.impact, r);
  r = drive(30, none, [](float t) { return t < 10 ? 90.f : 0.f; }, [](float t) { return t < 10 ? 0.f : fminf(90, (t - 10) * 60); }); check("bus rolls onto its side", r.roll == 1, r);
  r = drive(60, none, at(20), [](float t) { return 18 * sinf(t); }); check("leaning 18 degrees on a rough track", !r.roll && !r.impact, r);
  r = drive(30, [](float t) { return Vec{pulse(t, 10, 0.12f, -14), 0, 0}; }, at(0), [](float) { return 0.f; }, 0, false); check("crash with no GPS", r.impact == 1, r);
  printf(failed ? "\n%d failed\n" : "\nAll passed\n", failed); return failed ? 1 : 0;
}
