// Crash detection for the BES bus tracker. Plain C++ with no hardware calls, so it is tested on a PC (firmware/tracker/test).
//
// Idea: potholes give short, mostly vertical jolts. A crash takes a lot of speed out of the bus sideways or forwards.
// So we add up the horizontal acceleration over 150 ms (the change in speed), and look at more than one sign:
//   impact   = big change in speed + strong peak + the bus was moving + the bus is then (almost) standing still
//   rollover = the bus stays tilted more than 60 degrees for 1.5 s
// The limits are starting values. They must be tuned with recorded trips on real Namibian roads before anyone relies on them.
#pragma once
#include <math.h>

namespace bes {
struct Vec { float x, y, z; };
inline float dot(Vec a, Vec b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline float len(Vec a) { return sqrtf(dot(a, a)); }

enum Event { NONE = 0, IMPACT, ROLLOVER, BRAKE, BUMP };

struct Limits {
  float dvImpact = 5.5f;      // m/s lost or gained within 150 ms (about 20 km/h)
  float peakImpact = 4.0f;    // g, horizontal
  float minSpeed = 15.0f;     // km/h before the impact
  float stopSpeed = 10.0f;    // km/h after it
  float dvSevere = 11.0f;     // m/s: so strong that we do not wait for the stop
  unsigned confirmMs = 12000; // time allowed to come to a stop
  float tiltDeg = 60.0f; unsigned tiltMs = 1500;
  float brake = 0.45f; unsigned brakeMs = 600; // g, kept up for this long
  float bump = 2.5f;          // g, vertical
};

class CrashDetector {
 public:
  static constexpr int RATE = 200, WIN = 30; // samples per second, samples in 150 ms
  Limits lim; float peakG = 0, dv = 0, tilt = 0;

  void setMount(Vec restingG) { up_ = scale(restingG, 1 / len(restingG)); g_ = lean_ = up_; mounted_ = true; } // which way is up, measured when parked
  bool mounted() const { return mounted_; }
  void setSpeed(float kmh, bool valid) { speed_ = kmh; speedOk_ = valid; }

  // Call 200 times a second with acceleration in g. Returns an event once.
  Event update(Vec a, unsigned long ms) {
    if (!mounted_) return NONE;
    const float n = len(a), k = fabsf(n - 1) < 0.3f ? 0.002f : 0.0002f; // follow gravity slowly, and almost not at all during jolts
    g_ = {g_.x + (a.x - g_.x) * k, g_.y + (a.y - g_.y) * k, g_.z + (a.z - g_.z) * k};
    lean_ = {lean_.x + (a.x - lean_.x) * 0.01f, lean_.y + (a.y - lean_.y) * 0.01f, lean_.z + (a.z - lean_.z) * 0.01f}; const float ll = fmaxf(len(lean_), 0.05f); // quicker, only for the tilt
    const float gl = len(g_); const Vec u = gl > 0.2f ? scale(g_, 1 / gl) : up_;
    const Vec m = {a.x - g_.x, a.y - g_.y, a.z - g_.z}; const float v = dot(m, u); const Vec h = {m.x - u.x * v, m.y - u.y * v, m.z - u.z * v};

    sum_ = {sum_.x + h.x - buf_[i_].x, sum_.y + h.y - buf_[i_].y, sum_.z + h.z - buf_[i_].z}; buf_[i_] = h; hist_[i_] = len(h); i_ = (i_ + 1) % WIN;
    if (i_ == 0) { sum_ = {0, 0, 0}; for (const Vec& b : buf_) sum_ = {sum_.x + b.x, sum_.y + b.y, sum_.z + b.z}; } // stop rounding errors from growing
    const float change = len(sum_) * 9.81f / RATE;

    // rollover
    tilt = acosf(fmaxf(-1, fminf(1, dot(lean_, up_) / ll))) * 57.2958f;
    if (tilt > lim.tiltDeg) { if (!tiltAt_) tiltAt_ = ms ? ms : 1; if (!rolled_ && ms - tiltAt_ >= lim.tiltMs) { rolled_ = true; waiting_ = false; return ROLLOVER; } } else { tiltAt_ = 0; if (tilt < lim.tiltDeg * 0.5f) rolled_ = false; }

    // impact
    if (!waiting_ && ms >= quietUntil_ && change >= lim.dvImpact) {
      float p = 0; for (float x : hist_) p = fmaxf(p, x);
      if (p >= lim.peakImpact && (!speedOk_ || speed_ >= lim.minSpeed)) { waiting_ = true; since_ = ms; peakG = p; dv = change * 3.6f; }
    }
    if (waiting_) {
      dv = fmaxf(dv, change * 3.6f); peakG = fmaxf(peakG, len(h));
      const bool stopped = speedOk_ && speed_ < lim.stopSpeed && ms - since_ > 1500, severe = dv >= lim.dvSevere * 3.6f && ms - since_ > 200;
      if (stopped || severe || (!speedOk_ && ms - since_ > 3000)) { waiting_ = false; quietUntil_ = ms + 30000; return IMPACT; }
      if (ms - since_ > lim.confirmMs) { waiting_ = false; quietUntil_ = ms + 5000; return BUMP; } // kept driving: a hard knock, not a crash
      return NONE;
    }

    // driving style
    slow_ = slow_ + (len({h.x, h.y, h.z}) - slow_) * 0.02f;
    if (slow_ > lim.brake) { if (!brakeAt_) brakeAt_ = ms ? ms : 1; if (!braked_ && ms - brakeAt_ > lim.brakeMs) { braked_ = true; peakG = slow_; return BRAKE; } } else { brakeAt_ = 0; if (slow_ < lim.brake * 0.6f) braked_ = false; }
    // A bump has its own pause: it must never silence the crash check, because a crash often starts with a jolt upwards.
    if (fabsf(v) > lim.bump && ms >= bumpAfter_) { bumpAfter_ = ms + 1000; peakG = fabsf(v); return BUMP; }
    return NONE;
  }

 private:
  static Vec scale(Vec a, float k) { return {a.x * k, a.y * k, a.z * k}; }
  Vec up_{0, 0, 1}, g_{0, 0, 1}, lean_{0, 0, 1}, sum_{0, 0, 0}, buf_[WIN]{}; float hist_[WIN]{}, speed_ = 0, slow_ = 0; int i_ = 0;
  bool mounted_ = false, speedOk_ = false, waiting_ = false, rolled_ = false, braked_ = false; unsigned long since_ = 0, tiltAt_ = 0, brakeAt_ = 0, quietUntil_ = 0, bumpAfter_ = 0;
};
}  // namespace bes
