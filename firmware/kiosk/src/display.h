// Screen and touch wiring of the ESP32-8048S070C board (7 inch, 800 x 480 RGB, GT911 touch).
// Boards with the same name can differ. If the picture is wrong, compare these pins with the paper that came with yours.
#pragma once
#define LGFX_USE_V1
#include <LovyanGFX.hpp>
#include <lgfx/v1/platforms/esp32s3/Panel_RGB.hpp>
#include <lgfx/v1/platforms/esp32s3/Bus_RGB.hpp>

class LGFX : public lgfx::LGFX_Device {
  lgfx::Bus_RGB bus; lgfx::Panel_RGB panel; lgfx::Light_PWM light; lgfx::Touch_GT911 touch;
 public:
  LGFX() {
    { auto c = panel.config(); c.memory_width = c.panel_width = 800; c.memory_height = c.panel_height = 480; panel.config(c); }
    { auto c = panel.config_detail(); c.use_psram = 1; panel.config_detail(c); }
    { auto c = bus.config(); c.panel = &panel;
      c.pin_d0 = 15; c.pin_d1 = 7; c.pin_d2 = 6; c.pin_d3 = 5; c.pin_d4 = 4;                    // blue
      c.pin_d5 = 9; c.pin_d6 = 46; c.pin_d7 = 3; c.pin_d8 = 8; c.pin_d9 = 16; c.pin_d10 = 1;     // green
      c.pin_d11 = 14; c.pin_d12 = 21; c.pin_d13 = 47; c.pin_d14 = 48; c.pin_d15 = 45;            // red
      c.pin_henable = 41; c.pin_vsync = 40; c.pin_hsync = 39; c.pin_pclk = 42; c.freq_write = 12000000;
      c.hsync_polarity = 0; c.hsync_front_porch = 8; c.hsync_pulse_width = 2; c.hsync_back_porch = 43;
      c.vsync_polarity = 0; c.vsync_front_porch = 8; c.vsync_pulse_width = 2; c.vsync_back_porch = 12; c.pclk_idle_high = 1; bus.config(c); }
    panel.setBus(&bus);
    { auto c = light.config(); c.pin_bl = 2; light.config(c); } panel.light(&light);
    { auto c = touch.config(); c.x_min = 0; c.x_max = 799; c.y_min = 0; c.y_max = 479; c.pin_int = -1; c.pin_rst = 38; c.bus_shared = false; c.offset_rotation = 0; c.i2c_port = 0; c.pin_sda = 19; c.pin_scl = 20; c.freq = 400000; c.i2c_addr = 0x14; touch.config(c); } panel.setTouch(&touch);
    setPanel(&panel);
  }
};
