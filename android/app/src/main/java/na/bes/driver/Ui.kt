package na.bes.driver

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.content.res.ColorStateList
import android.net.Uri
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.content.res.ResourcesCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

const val NAVY = 0xFF071C40.toInt(); const val BLUE = 0xFF0B46B8.toInt(); const val PALE = 0xFFEAF3FD.toInt(); const val RED = 0xFFC3142D.toInt(); const val GREEN = 0xFF0B7A3B.toInt(); const val AMBER = 0xFF9A5B00.toInt(); const val GREY = 0xFF55627A.toInt(); const val WHITE = Color.WHITE

/** Small set of building blocks, so every screen looks the same. Big letters and big buttons: people use this outside, in the sun and in a hurry. */
class Ui(val c: Context) {
    fun dp(v: Int) = (v * c.resources.displayMetrics.density + .5f).toInt()
    private val regular = ResourcesCompat.getFont(c, R.font.kulim_regular); private val bold = ResourcesCompat.getFont(c, R.font.kulim_bold); val head = ResourcesCompat.getFont(c, R.font.tilt_neon)
    fun shape(color: Int, r: Int = 16, line: Int = 0) = GradientDrawable().apply { setColor(color); cornerRadius = dp(r).toFloat(); if (line != 0) setStroke(dp(2), line) }

    fun text(s: CharSequence, size: Float = 17f, color: Int = NAVY, strong: Boolean = false) = TextView(c).apply { text = s; textSize = size; setTextColor(color); typeface = if (strong) bold else regular; setLineSpacing(0f, 1.12f) }
    fun title(s: String, size: Float = 30f, color: Int = NAVY) = text(s, size, color).apply { typeface = head; ViewCompat.setAccessibilityHeading(this, true) }
    fun button(s: String, back: Int = BLUE, ink: Int = WHITE, line: Int = 0, size: Float = 18f, f: () -> Unit) = TextView(c).apply {
        text = s; textSize = size; setTextColor(ink); typeface = bold; gravity = Gravity.CENTER; minHeight = dp(58); setPadding(dp(18), dp(12), dp(18), dp(12)); isClickable = true; isFocusable = true
        background = RippleDrawable(ColorStateList.valueOf(0x33FFFFFF.takeIf { back != WHITE } ?: 0x220B46B8), shape(back, 29, line), null); setOnClickListener { f() }; ViewCompat.setAccessibilityDelegate(this, asButton)
    }
    private val asButton = object : androidx.core.view.AccessibilityDelegateCompat() { override fun onInitializeAccessibilityNodeInfo(v: View, i: androidx.core.view.accessibility.AccessibilityNodeInfoCompat) { super.onInitializeAccessibilityNodeInfo(v, i); i.className = "android.widget.Button" } }
    fun quiet(s: String, f: () -> Unit) = button(s, WHITE, BLUE, 0xFFB9CBE6.toInt(), f = f)
    fun field(hint: String, type: Int) = EditText(c).apply { this.hint = hint; inputType = type; textSize = 20f; typeface = regular; setTextColor(NAVY); setHintTextColor(GREY); background = shape(WHITE, 12, 0xFFA9B6C8.toInt()); setPadding(dp(16), dp(14), dp(16), dp(14)); minHeight = dp(58) }
    fun column(vararg v: View?, gap: Int = 14, pad: Int = 0) = LinearLayout(c).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(pad), dp(pad), dp(pad), dp(pad)); for (x in v.filterNotNull()) addView(x, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { if (childCount > 0) topMargin = dp(gap) }) }
    fun row(vararg v: View, gap: Int = 12) = LinearLayout(c).apply { gravity = Gravity.CENTER_VERTICAL; for (x in v) addView(x, LinearLayout.LayoutParams(0, MATCH_PARENT, 1f).apply { if (childCount > 0) marginStart = dp(gap) }) }
    fun card(vararg v: View?, color: Int = PALE, gap: Int = 8) = column(*v, gap = gap, pad = 18).apply { background = shape(color, 18) }
    fun space(h: Int) = android.widget.Space(c).apply { minimumHeight = dp(h) }

    /** A page with a dark head. The parts stay clear of the status bar and the keyboard. */
    fun page(top: String, sub: String = "", back: (() -> Unit)? = null, body: View, foot: View? = null, color: Int = NAVY): View {
        val hd = column(back?.let { text("‹  Back", 17f, WHITE, true).apply { minHeight = dp(48); gravity = Gravity.CENTER_VERTICAL; isClickable = true; isFocusable = true; ViewCompat.setAccessibilityDelegate(this, asButton); contentDescription = "Back"; setOnClickListener { it() } } }, title(top, 28f, WHITE), sub.takeIf { it.isNotEmpty() }?.let { text(it, 16f, 0xFFCFE0F7.toInt()) }, gap = 2).apply { setPadding(dp(20), dp(if (back == null) 18 else 4), dp(20), dp(18)); setBackgroundColor(color) }
        val all = LinearLayout(c).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(WHITE); addView(hd, MATCH_PARENT, WRAP_CONTENT)
            addView(ScrollView(c).apply { isFillViewport = true; addView(FrameLayout(c).apply { setPadding(dp(20), dp(20), dp(20), dp(24)); addView(body, MATCH_PARENT, WRAP_CONTENT) }) }, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
            foot?.let { addView(FrameLayout(c).apply { setPadding(dp(20), dp(10), dp(20), dp(16)); addView(it, MATCH_PARENT, WRAP_CONTENT) }, MATCH_PARENT, WRAP_CONTENT) } }
        return safe(all, color)
    }
    fun safe(v: View, color: Int): View { val box = FrameLayout(c).apply { setBackgroundColor(color); addView(v, MATCH_PARENT, MATCH_PARENT) }
        ViewCompat.setOnApplyWindowInsetsListener(box) { b, i -> val s = i.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime()); b.setPadding(s.left, s.top, s.right, s.bottom); WindowInsetsCompat.CONSUMED }; return box }
}

/** A button that must be held, so that a bump, a fall or a shaking hand does not press it. Screen readers can press it as usual. */
@SuppressLint("ViewConstructor")
class HoldButton(ui: Ui, label: String, private val fill: Int, private val back: Int, ink: Int, private val ms: Long, private val done: () -> Unit) : TextView(ui.c) {
    private var from = 0L; private val p = Paint(Paint.ANTI_ALIAS_FLAG); private val r = RectF()
    init { text = label; textSize = 21f; setTextColor(ink); typeface = ResourcesCompat.getFont(ui.c, R.font.kulim_bold); gravity = Gravity.CENTER; minHeight = ui.dp(84); setPadding(ui.dp(20), ui.dp(14), ui.dp(20), ui.dp(14)); isClickable = true; isFocusable = true; contentDescription = "$label. Hold the button." }
    override fun onDraw(c: Canvas) {
        val k = height / 2f; r.set(0f, 0f, width.toFloat(), height.toFloat()); p.color = back; c.drawRoundRect(r, k, k, p)
        if (from > 0) { val f = ((System.currentTimeMillis() - from) / ms.toFloat()).coerceAtMost(1f); c.save(); c.clipRect(0f, 0f, width * f, height.toFloat()); p.color = fill; c.drawRoundRect(r, k, k, p); c.restore(); if (f >= 1f) { from = 0; performHapticFeedback(HapticFeedbackConstants.LONG_PRESS); post(done) } else postInvalidateOnAnimation() }
        super.onDraw(c)
    }
    @SuppressLint("ClickableViewAccessibility") // performClick is for screen readers and does the same thing
    override fun onTouchEvent(e: MotionEvent): Boolean { when (e.actionMasked) { MotionEvent.ACTION_DOWN -> { from = System.currentTimeMillis(); parent?.requestDisallowInterceptTouchEvent(true); invalidate() }; MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> { from = 0; invalidate() } }; return true }
    override fun performClick(): Boolean { super.performClick(); done(); return true }
}

fun View.pad(ui: Ui, h: Int, v: Int): View = apply { setPadding(ui.dp(h), ui.dp(v), ui.dp(h), ui.dp(v)) }
fun View.off() { (parent as? ViewGroup)?.removeView(this) }
fun Activity.dial(number: String) { runCatching { startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + number.filter { it.isDigit() || it == '+' }))) } }
fun Activity.sms(number: String, body: String) { runCatching { startActivity(Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + number.filter { it.isDigit() || it == '+' })).putExtra("sms_body", body)) } }
fun Activity.web(url: String) { runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } }
