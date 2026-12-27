package na.bes.driver

import android.media.AudioAttributes
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.speech.tts.TextToSpeech
import android.view.Gravity
import android.view.WindowManager
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import java.util.Locale

/** After a hard jolt: one question, three big answers. Then what happens next, in calm words. */
class AskActivity : ComponentActivity() {
    private val ui by lazy { Ui(this) }; private val h = Handler(Looper.getMainLooper()); private var shown: Alarm.State? = null
    private var count: TextView? = null; private var status: TextView? = null; private var tone: ToneGenerator? = null; private var voice: TextToSpeech? = null; private var beats = 0

    override fun onCreate(b: Bundle?) {
        super.onCreate(b); window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true) } else @Suppress("DEPRECATION") window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) { override fun handleOnBackPressed() { if (Alarm.now?.state != Alarm.State.ASKING) leave() } })
        if (Alarm.now == null) return finish(); if (Alarm.now?.state == Alarm.State.ASKING) sound(); draw()
    }
    override fun onNewIntent(i: android.content.Intent) { super.onNewIntent(i); if (Alarm.now?.state == Alarm.State.ASKING && tone == null) sound(); draw() }
    override fun onResume() { super.onResume(); h.removeCallbacks(tick); h.post(tick) }
    override fun onPause() { super.onPause(); h.removeCallbacks(tick) }
    override fun onDestroy() { hush(); super.onDestroy() }

    private fun sound() { // the alarm volume of the phone, so it is heard when the ringer is silent
        tone = runCatching { ToneGenerator(AudioManager.STREAM_ALARM, 90) }.getOrNull()
        voice = runCatching { TextToSpeech(this) { if (it == TextToSpeech.SUCCESS) voice?.apply { language = Locale.UK; setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build()); speak("Is everyone OK? If all is well, hold the green button.", TextToSpeech.QUEUE_FLUSH, null, "ask") } } }.getOrNull()
    }
    private fun hush() { tone?.release(); tone = null; voice?.shutdown(); voice = null; vib()?.cancel() }
    @Suppress("DEPRECATION") private fun vib() = getSystemService(VIBRATOR_SERVICE) as? Vibrator

    private val tick = object : Runnable { override fun run() {
        val n = Alarm.now ?: return finish(); Alarm.tick(); if (n.state != shown) draw()
        if (n.state == Alarm.State.ASKING) { count?.text = "${((n.until - System.currentTimeMillis()) / 1000).coerceAtLeast(0)}"; if (beats++ % 2 == 0) { tone?.startTone(ToneGenerator.TONE_PROP_BEEP2, 400); if (Build.VERSION.SDK_INT >= 26) vib()?.vibrate(VibrationEffect.createOneShot(350, 255)) else @Suppress("DEPRECATION") vib()?.vibrate(350) } } else hush()
        status?.text = sent(n)
        h.postDelayed(this, 1000)
    } }

    private fun sent(n: Alarm.Now) = when { Store.practice -> "Practice: nothing was sent."; !Outbox.has(n.ref) -> "Sent to BES."; else -> "Sending to BES. If this stays here, there is no signal: please phone or send an SMS." }
    private fun call(n: String) { if (Store.practice) android.widget.Toast.makeText(this, "Practice: this would call $n.", android.widget.Toast.LENGTH_LONG).show() else dial(n) }

    fun draw() {
        val n = Alarm.now ?: return; shown = n.state; count = null; status = null
        when (n.state) {
            Alarm.State.ASKING -> {
                count = ui.text("${Alarm.SECONDS}", 54f, NAVY).apply { typeface = ui.head; gravity = Gravity.CENTER }
                setContentView(ui.page("Is everyone OK?", "The phone felt ${mapOf("rollover" to "that it tipped over").getOrDefault(n.kind, "a hard jolt")}. If it was a pothole or the phone fell, all is well.", null, ui.column(
                    HoldButton(ui, "Yes, everyone is OK", 0xFF075227.toInt(), GREEN, WHITE, 900) { answer(Alarm.State.OK) }, ui.text("Hold the green button for one second.", 16f, GREY).apply { gravity = Gravity.CENTER }, ui.space(4),
                    ui.quiet("Nobody is hurt, but the bus has a problem") { answer(Alarm.State.PROBLEM) }, ui.button("We need help", RED, size = 22f) { answer(Alarm.State.HELP) }.apply { minHeight = ui.dp(76) }, count, ui.text("seconds. Without an answer, the BES office phones you. Families are not told anything now.", 16f, GREY).apply { gravity = Gravity.CENTER }), color = BLUE))
            }
            Alarm.State.OK -> { Alarm.close(this); finish() }
            Alarm.State.PROBLEM -> after("Thank you", "The BES office gets your answer and will phone you.", BLUE, listOf("Stop in a safe place and switch on the hazard lights.", "Put the triangle on the road. Keep people away from the road.", "The office checks with you first. Then it tells the families that the bus is late and that everyone is safe."), false)
            Alarm.State.HELP, Alarm.State.SILENT -> after(if (n.state == Alarm.State.HELP) "Help is being asked for" else "The office will phone you", if (n.state == Alarm.State.HELP) "The BES office and the bus owner get the place of the bus." else "You did not answer, so the BES office and the owner are told.", RED, listOf("Phone 9682 or 10111 yourself, if you can. BES does not call them for you.", "Stop in a safe place. Help the people first.", "Do not post pictures and do not phone families. A person from BES tells them, when we know more."), true)
        }
    }
    private fun after(title: String, sub: String, color: Int, steps: List<String>, help: Boolean) {
        val n = Alarm.now!!; status = ui.text(sent(n), 16f, NAVY, true); val at = if (n.lat != null) " maps.google.com/?q=${n.lat},${n.lng}" else ""
        val calls = if (help) arrayOf(ui.button("Call MVA Fund, 9682", RED) { call("9682") }, ui.button("Call police, 10111", RED) { call("10111") }) else emptyArray()
        setContentView(ui.page(title, sub, null, ui.column(ui.card(status), *calls, Store.help.ifEmpty { null }?.let { ui.quiet("Call BES, $it") { dial(it) } }, Store.office.ifEmpty { null }?.let { ui.quiet("Send an SMS to BES") { sms(it, "BES bus: " + (if (help) "we need help." else "bus problem, nobody is hurt.") + at) } },
            *steps.mapIndexed { i, s -> ui.text("${i + 1}.  $s") }.toTypedArray(), if (help) HoldButton(ui, "False alarm: everyone is OK", 0xFF075227.toInt(), GREEN, WHITE, 1500) { answer(Alarm.State.OK) } else null, ui.quiet("Back to the trip") { leave() }), color = color))
    }
    private fun answer(s: Alarm.State) { hush(); Alarm.answer(s); Api.work({ Outbox.send(null) { org.json.JSONObject() } }); draw() }
    private fun leave() { Alarm.close(this); finish() }
}
