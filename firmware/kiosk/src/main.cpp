// BES kiosk: 7 inch touch screen (800 x 480), 58 mm receipt printer, Wi-Fi to a 4G router.
// Follows the same steps as web/kiosk.html. Board: ESP32-8048S070C (ESP32-S3, 16 MB flash, 8 MB PSRAM). See docs/hardware.md.
#include <Arduino.h>
#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <esp_task_wdt.h>
#include <time.h>
#include <functional>
#include <vector>
#include "config.h"
#include "display.h"

LGFX lcd; HardwareSerial& printer = Serial1; constexpr int PRINT_TX = 17, PRINT_RX = 18;
constexpr uint32_t SUN = 0xBFDBF7, RED = 0x0B46B8, INK = 0x0F1F3A, PALE = 0xEAF3FD, WHITE = 0xFFFFFF, GONE = 0xD3D3D3, SOFT = 0xF4F4F4;
const lgfx::IFont *BIG = &fonts::FreeSansBold24pt7b, *MID = &fonts::FreeSansBold18pt7b, *BODY = &fonts::FreeSansBold12pt7b, *SMALL = &fonts::FreeSans12pt7b;

struct Town { const char *id, *name; };
const Town TOWNS[] = {{"oshakati", "Oshakati"}, {"ondangwa", "Ondangwa"}, {"rundu", "Rundu"}, {"katima", "Katima Mulilo"}, {"swakopmund", "Swakopmund"}, {"walvisbay", "Walvis Bay"}, {"otjiwarongo", "Otjiwarongo"}, {"tsumeb", "Tsumeb"}, {"keetmanshoop", "Keetmanshoop"}, {"gobabis", "Gobabis"}, {"windhoek", "Windhoek"}, {"ongwediva", "Ongwediva"},
  {"divundu", "Divundu"}, {"eenhana", "Eenhana"}, {"grootfontein", "Grootfontein"}, {"karasburg", "Karasburg"}, {"karibib", "Karibib"}, {"kongola", "Kongola"}, {"luderitz", "Luderitz"}, {"mariental", "Mariental"}, {"okahandja", "Okahandja"}, {"omuthiya", "Omuthiya"}, {"opuwo", "Opuwo"}, {"oshikango", "Oshikango"}, {"otavi", "Otavi"}, {"outapi", "Outapi"}, {"outjo", "Outjo"}, {"rehoboth", "Rehoboth"}, {"ruacana", "Ruacana"}, {"usakos", "Usakos"}};
String townName(const String& id) { for (auto& t : TOWNS) if (id == t.id) return t.name; return id; }
struct Trip { String id, status, reg, brand, place; int fare, free, seats; double when; std::vector<int> open; };

enum Screen { START, TO, ALL, BUSES, SEAT, NAME, PHONE, FAMILY, PAY, DONE, NOTICE }; Screen screen = START;
String to, typed, phone, family, notice, code, ticketLink, bankLine; Screen noticeBack = START; std::vector<Trip> trips; Trip trip; std::vector<int> seats; std::vector<String> names; int total = 0; double until = 0; String payBy; bool slipOk = true;
struct Btn { int x, y, w, h; std::function<void()> go; }; std::vector<Btn> btns; uint32_t touchedAt = 0; bool dirty = true;
void show(Screen s) { screen = s; dirty = true; }
void tell(const String& m, Screen back) { notice = m; noticeBack = back; show(NOTICE); }
void clearAll() { to = typed = phone = family = code = ticketLink = bankLine = payBy = ""; trips.clear(); seats.clear(); names.clear(); trip = Trip(); total = 0; show(START); }

// ---------- server ----------
int api(const char* action, const String& body, JsonDocument& out, const JsonDocument* filter = nullptr) { // returns the HTTP code, or 0 with no connection
  if (WiFi.status() != WL_CONNECTED) return 0; WiFiClientSecure c; c.setCACert(BES_ROOT_CA); c.setTimeout(12); HTTPClient h; h.setTimeout(12000); if (!h.begin(c, String("https://" BES_HOST "/api/") + action)) return 0;
  h.useHTTP10(true); h.addHeader("Content-Type", "application/json"); h.addHeader("X-Device", BES_DEVICE_ID); h.addHeader("X-Key", BES_DEVICE_KEY); const int r = h.POST(body);
  if (r > 0) { if (r == 200 && filter) deserializeJson(out, h.getStream(), DeserializationOption::Filter(*filter)); else deserializeJson(out, h.getStream()); } h.end(); return r > 0 ? r : 0;
}
String clockText(double ms) { const time_t t = (time_t)(ms / 1000) + 7200; tm x; gmtime_r(&t, &x); const time_t n = time(nullptr) + 7200; tm y; gmtime_r(&n, &y); char b[24]; if (x.tm_yday == y.tm_yday) strftime(b, sizeof b, "%H:%M", &x); else strftime(b, sizeof b, "%a %d %b %H:%M", &x); return b; } // Namibia is UTC+2
String money(int c) { String s = "N$" + String(c / 100); if (c % 100) s += "." + String(c % 100 / 10) + String(c % 10); return s; }
void readTrip(JsonObject o, Trip& t) { t = Trip(); t.id = o["id"].as<String>(); t.status = o["status"].as<String>(); t.reg = o["bus"]["reg"].as<String>(); t.brand = o["bus"]["brand"] | ""; t.place = o["place"].as<String>(); t.fare = o["fare"]; t.free = o["free"]; t.seats = o["seats"]; int i = 0, at = 0; for (JsonVariant s : o["stops"].as<JsonArray>()) { if (s == BES_TOWN) at = i; i++; } t.when = t.status == "departed" ? o["eta"][at].as<double>() : o["leaveAt"].isNull() ? o["leaveBy"].as<double>() : o["leaveAt"].as<double>(); if (t.status != "departed" && o["leaveAt"].isNull()) t.status = "filling"; for (JsonVariant s : o["freeList"].as<JsonArray>()) t.open.push_back(s); }
void busy() { lcd.fillRect(0, 440, 800, 40, INK); lcd.setTextColor(WHITE); lcd.setFont(BODY); lcd.setTextDatum(middle_center); lcd.drawString("Please wait", 400, 460); }
void findBuses() {
  busy(); JsonDocument d, f; for (const char* k : {"id", "status", "place", "fare", "free", "seats", "stops", "eta", "leaveAt", "leaveBy", "freeList", "open"}) f[0][k] = true; f[0]["bus"]["reg"] = true; f[0]["bus"]["brand"] = true;
  const int r = api("search", "{\"from\":\"" BES_TOWN "\",\"to\":\"" + to + "\"}", d, &f); if (r != 200) return tell(r ? "Something went wrong. Please try again." : "This kiosk has no connection now. Please try again soon.", TO);
  trips.clear(); for (JsonObject o : d.as<JsonArray>()) if (o["open"].as<bool>() && trips.size() < 4) { Trip t; readTrip(o, t); trips.push_back(t); } show(BUSES);
}
void printSlip();
void book(const char* method) {
  busy(); JsonDocument q, d; q["tripId"] = trip.id; q["from"] = BES_TOWN; q["to"] = to; for (auto& n : names) q["names"].add(n); for (int s : seats) q["seats"].add(s); q["phone"] = phone; q["family"] = family; q["method"] = method; String b; serializeJson(q, b);
  const int r = api("book", b, d); if (r == 409) { seats.clear(); names.clear(); return tell(d["error"].as<String>(), TO); } if (r != 200) return tell(r ? d["error"].as<String>() : "No connection. Your seat was not booked.", PAY);
  code = d["code"].as<String>(); total = d["total"]; until = d["holdUntil"]; payBy = method; ticketLink = "https://" BES_HOST "/#/ticket/" + d["token"].as<String>(); bankLine = d["bank"]["name"].as<String>() + ", " + d["bank"]["bank"].as<String>() + ", account " + d["bank"]["account"].as<String>(); printSlip(); show(DONE);
}

// ---------- receipt printer: ESC/POS over serial ----------
void esc(std::initializer_list<uint8_t> b) { for (uint8_t x : b) printer.write(x); }
bool paper() { while (printer.available()) printer.read(); esc({0x10, 0x04, 0x04}); const uint32_t t = millis(); while (!printer.available() && millis() - t < 300) delay(5); return printer.available() && !(printer.read() & 0x60); } // DLE EOT 4: paper sensor
void printQr(const String& s) { const uint16_t n = s.length() + 3; esc({0x1D, 0x28, 0x6B, 4, 0, 49, 65, 50, 0}); esc({0x1D, 0x28, 0x6B, 3, 0, 49, 67, 6}); esc({0x1D, 0x28, 0x6B, 3, 0, 49, 69, 49}); esc({0x1D, 0x28, 0x6B, (uint8_t)(n & 255), (uint8_t)(n >> 8), 49, 80, 48}); printer.print(s); esc({0x1D, 0x28, 0x6B, 3, 0, 49, 81, 48}); }
void printSlip() {
  slipOk = paper(); if (!slipOk) return; esc({0x1B, 0x40, 0x1B, 0x61, 1, 0x1D, 0x21, 0x11}); printer.println("BES"); esc({0x1D, 0x21, 0}); printer.println("Bus Excellence System\n"); printer.println(townName(BES_TOWN) + " to " + townName(to)); String s = "Seat "; for (size_t i = 0; i < seats.size(); i++) s += (i ? ", " : "") + String(seats[i]); printer.println(s + "  Bus " + trip.reg); if (trip.brand.length()) printer.println(trip.brand); printer.println(trip.place + "\n");
  esc({0x1D, 0x21, 0x11}); printer.println(code); esc({0x1D, 0x21, 0}); printer.println("Pay " + money(total) + " before " + clockText(until)); printer.println("NOT PAID YET\n"); if (payBy == "transfer") printer.println(bankLine + "\nReference: " + code + "\n"); if (payBy == "agent") printer.println("Pay cash at the BES desk.\nWait for the SMS that says paid.\n"); printQr(ticketLink); printer.println("\nScan to pay or see your ticket\nMVA Fund 9682  Police 10111\n\n\n");
}

// ---------- drawing ----------
void button(int x, int y, int w, int h, const String& label, uint32_t bg, uint32_t fg, std::function<void()> go, const lgfx::IFont* f = BODY, uint32_t edge = 0, const String& second = "") {
  lcd.fillRoundRect(x, y, w, h, 5, bg); if (edge) { lcd.drawRoundRect(x, y, w, h, 5, edge); lcd.drawRoundRect(x + 1, y + 1, w - 2, h - 2, 5, edge); } lcd.setTextColor(fg); lcd.setTextDatum(middle_center); lcd.setFont(f); float z = 1; const int tw = lcd.textWidth(label); if (tw > w - 10) z = float(w - 10) / tw; lcd.setTextSize(z);
  lcd.drawString(label, x + w / 2, y + h / 2 - (second.length() ? 15 : 0)); lcd.setTextSize(1); if (second.length()) { lcd.setFont(SMALL); lcd.drawString(second, x + w / 2, y + h / 2 + 18); } if (go) btns.push_back({x, y, w, h, go});
}
void words(const String& s, int x, int y, const lgfx::IFont* f, uint32_t c = INK, int width = 760) { lcd.setFont(f); lcd.setTextColor(c); lcd.setTextDatum(top_left); String line; int i = 0; while (i <= (int)s.length()) { int e = s.indexOf(' ', i); if (e < 0) e = s.length(); const String w = s.substring(i, e), t = line.length() ? line + " " + w : w; if (lcd.textWidth(t) > width && line.length()) { lcd.drawString(line, x, y); y += lcd.fontHeight() + 4; line = w; } else line = t; i = e + 1; } lcd.drawString(line, x, y); }
void top(const String& t, Screen back, bool hasBack = true) { lcd.fillRect(0, 0, 800, 72, SUN); lcd.fillRect(0, 72, 800, 4, RED); words(t, 18, 20, MID); if (hasBack) button(536, 12, 96, 50, "Back", SUN, INK, [back] { if (back == SEAT) { names.clear(); typed = ""; } show(back); }, BODY, INK); button(642, 12, 142, 50, "Start again", SUN, INK, clearAll, BODY, INK); }
void box(const String& s) { lcd.drawRoundRect(18, 90, 600, 64, 5, INK); lcd.drawRoundRect(19, 91, 598, 62, 5, INK); words(s, 34, 106, MID); }
void letters() { const char* R[] = {"QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM-'"}; for (int r = 0; r < 3; r++) { const int n = strlen(R[r]), x0 = 400 - n * 39; for (int i = 0; i < n; i++) { const char c = R[r][i]; button(x0 + i * 78, 170 + r * 76, 70, 68, String(c), SOFT, INK, [c] { if (typed.length() < 28) typed += (typed.length() && typed[typed.length() - 1] != ' ' && typed[typed.length() - 1] != '-') ? (char)tolower(c) : c; dirty = true; }, MID, GONE); } } button(170, 398, 340, 68, "Space", SOFT, INK, [] { if (typed.length() && typed.length() < 28) typed += ' '; dirty = true; }, BODY, GONE); button(520, 398, 150, 68, "Delete", SOFT, INK, [] { typed.remove(max(0, (int)typed.length() - 1)); dirty = true; }, BODY, GONE); }
void digits(String& s) { const char* K = "123456789+0<"; for (int i = 0; i < 12; i++) { const char c = K[i]; button(160 + i % 3 * 162, 170 + i / 3 * 75, 152, 67, c == '<' ? "Delete" : String(c), SOFT, INK, [c, &s] { if (c == '<') s.remove(max(0, (int)s.length() - 1)); else if (s.length() < 13) s += c; dirty = true; }, c == '<' ? BODY : MID, GONE); } }
void next(bool on, std::function<void()> go, const String& l = "Next") { button(634, 90, 150, 64, l, on ? RED : GONE, on ? WHITE : INK, on ? go : nullptr, MID); }

void draw() {
  btns.clear(); lcd.startWrite(); lcd.fillScreen(WHITE);
  switch (screen) {
    case START: lcd.fillScreen(SUN); lcd.fillRect(0, 464, 800, 16, RED); lcd.setTextColor(INK); lcd.setTextDatum(middle_center); lcd.setFont(BIG); lcd.setTextSize(3); lcd.drawString("BES", 400, 140); lcd.setTextSize(1); lcd.setFont(&fonts::FreeSerifItalic24pt7b); lcd.drawString("Bus Excellence System", 400, 240); button(130, 320, 540, 90, "Touch to book a bus seat", INK, WHITE, nullptr, MID); btns.push_back({0, 0, 800, 480, [] { show(TO); }}); break;
    case TO: { top("Where are you going?", START, false); int n = 0; for (int i = 0; i < 12 && n < 11; i++) if (strcmp(TOWNS[i].id, BES_TOWN)) { const String id = TOWNS[i].id; button(18 + n % 4 * 194, 94 + n / 4 * 126, 182, 112, TOWNS[i].name, PALE, INK, [id] { to = id; findBuses(); }, BODY, SUN); n++; } button(18 + n % 4 * 194, 94 + n / 4 * 126, 182, 112, "Other towns", INK, WHITE, [] { show(ALL); }); break; }
    case ALL: { top("Where are you going?", TO); int n = 0; for (auto& t : TOWNS) if (strcmp(t.id, BES_TOWN)) { const String id = t.id; button(18 + n % 6 * 129, 90 + n / 6 * 77, 121, 69, t.name, PALE, INK, [id] { to = id; findBuses(); }, BODY, SUN); n++; } break; }
    case BUSES: { top(townName(BES_TOWN) + " to " + townName(to), TO); if (trips.empty()) { words("No bus with free seats now.", 40, 130, MID); words("Leave your number and we will send an SMS when a seat opens.", 40, 190, SMALL); button(40, 270, 330, 80, "Tell me by SMS", RED, WHITE, [] { typed = "watch"; show(PHONE); }, MID); break; }
      int y = 90; for (auto& t : trips) { lcd.fillRoundRect(18, y, 764, 88, 5, PALE); lcd.drawRoundRect(18, y, 764, 88, 5, SUN); words(t.status == "departed" ? "Here about " + clockText(t.when) : t.status == "filling" ? "Leaves when full, latest " + clockText(t.when) : "Leaves " + clockText(t.when), 36, y + 14, BODY); words((t.brand.length() ? t.brand + ", " : String()) + t.reg + ", " + String(t.free) + (t.free == 1 ? " seat left" : " seats left"), 36, y + 50, SMALL); lcd.setTextDatum(middle_right); lcd.setFont(MID); lcd.setTextColor(INK); lcd.drawString(money(t.fare), 764, y + 44); const Trip c = t; btns.push_back({18, y, 764, 88, [c] { trip = c; seats.clear(); names.clear(); show(SEAT); }}); y += 97; } break; }
    case SEAT: { top("Choose your seat", BUSES); const int per = 8, s = trip.seats > 40 ? 52 : 62; for (int i = 1; i <= trip.seats; i++) { const bool open = std::find(trip.open.begin(), trip.open.end(), i) != trip.open.end(), mine = std::find(seats.begin(), seats.end(), i) != seats.end(); button(18 + (i - 1) % per * (s + 6), 92 + (i - 1) / per * (s + 6), s, s, String(i), mine ? RED : open ? WHITE : GONE, mine ? WHITE : INK, open ? std::function<void()>([i, mine] { if (mine) seats.erase(std::find(seats.begin(), seats.end(), i)); else if (seats.size() < 6) seats.push_back(i); dirty = true; }) : nullptr, BODY, open ? INK : 0); }
      words("Touch one seat for each person.", 590, 100, SMALL, INK, 195); words(money(trip.fare * seats.size()), 590, 240, BIG); if (seats.size()) button(590, 330, 194, 80, "Next", RED, WHITE, [] { typed = ""; names.clear(); show(NAME); }, MID); break; }
    case NAME: top("Name for seat " + String(seats[names.size()]), SEAT); box(typed); next(typed.length() > 1, [] { typed.trim(); names.push_back(typed); typed = ""; show(names.size() == seats.size() ? PHONE : NAME); }); letters(); break;
    case PHONE: { const bool w = typed == "watch"; top("Your cellphone number", w ? BUSES : SEAT); box(phone); next(phone.length() >= 9, [w] { if (!w) return show(FAMILY); busy(); JsonDocument d; const int r = api("watch", "{\"from\":\"" BES_TOWN "\",\"to\":\"" + to + "\",\"phone\":\"" + phone + "\"}", d); tell(r == 200 ? "Saved. We will send you an SMS when a seat opens." : r ? d["error"].as<String>() : "No connection. Please try again soon.", r == 200 ? START : PHONE); }); digits(phone); break; }
    case FAMILY: top("Family number, to follow the bus", PHONE); box(family); next(true, [] { show(PAY); }, family.length() ? "Next" : "Skip"); digits(family); break;
    case PAY: top("How will you pay?", PHONE); button(18, 94, 764, 110, "Cash at the BES desk", PALE, INK, [] { book("agent"); }, MID, SUN, "Pay with your slip"); button(18, 216, 764, 110, "Card, on your own phone", PALE, INK, [] { book("dpo"); }, MID, SUN, "Scan the code and pay with DPO"); button(18, 338, 764, 110, "Bank app or wallet", PALE, INK, [] { book("transfer"); }, MID, SUN, "Use your booking code as the reference"); break;
    case DONE: top(slipOk ? "Take your slip" : "Take a photo of this screen", START, false); lcd.qrcode(ticketLink.c_str(), 24, 100, 300, 6); words(code, 360, 100, BIG); words("Pay " + money(total) + " before " + clockText(until), 360, 170, BODY, INK, 420); words(payBy == "agent" ? "Go to the BES desk and pay in cash. Wait for the SMS that says you have paid." : payBy == "dpo" ? "Scan the code with your phone and pay by card." : "Pay to " + bankLine + ". Reference " + code + ".", 360, 220, SMALL, INK, 420); button(360, 390, 420, 66, "Finish", INK, WHITE, clearAll, MID); break;
    case NOTICE: top("BES", noticeBack, false); words(notice, 40, 140, MID, INK, 720); button(40, 330, 220, 76, "OK", RED, WHITE, [] { noticeBack == START ? clearAll() : show(noticeBack); }, MID); break;
  }
  lcd.endWrite(); dirty = false;
}

void setup() {
  Serial.begin(115200); printer.begin(9600, SERIAL_8N1, PRINT_RX, PRINT_TX); lcd.init(); lcd.setBrightness(200); lcd.setColorDepth(16); WiFi.mode(WIFI_STA); WiFi.setAutoReconnect(true); WiFi.begin(BES_WIFI, BES_WIFI_PASSWORD); configTime(0, 0, "pool.ntp.org", "time.google.com"); esp_task_wdt_init(60, true); esp_task_wdt_add(nullptr);
}
void loop() {
  esp_task_wdt_reset(); if (dirty) draw(); static bool down = false; int32_t x, y; const bool t = lcd.getTouch(&x, &y);
  if (t && !down) { touchedAt = millis(); for (auto& b : btns) if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) { const auto go = b.go; go(); break; } } down = t;
  if (screen != START && millis() - touchedAt > (screen == DONE ? 60000u : 90000u)) clearAll(); // the next person never sees these details
  static uint32_t beat = 0; if (screen == START && (!beat || millis() - beat > 60000)) { beat = millis(); JsonDocument d; const bool p = paper(); api("beat", String("{\"paper\":") + (p ? "true" : "false") + ",\"info\":\"Wi-Fi " + String(WiFi.RSSI()) + " dBm\"}", d); }
  delay(15);
}
