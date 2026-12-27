package na.bes.driver

import android.app.Application
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class TicketsTest {
    private val app: Application get() = RuntimeEnvironment.getApplication()
    private val token = "ABCDEFGHJKMNPQRSTUVWX23456"
    private fun trip(status: String = "boarding") = json("id" to "t1", "status" to status, "stops" to JSONArray(listOf("windhoek", "tsumeb", "oshakati")), "people" to JSONArray(listOf(
        json("seat" to 1, "name" to "Anna A", "from" to "windhoek", "to" to "oshakati", "status" to "paid", "code" to "AAAAAA", "tail" to token.takeLast(8)), json("seat" to 2, "name" to "Ben B", "from" to "windhoek", "to" to "oshakati", "status" to "paid", "code" to "AAAAAA", "tail" to token.takeLast(8)),
        json("seat" to 3, "name" to "Cara C", "from" to "windhoek", "to" to "oshakati", "status" to "held", "code" to "CCCCCC", "tail" to "ZZZZZZZZ"), json("seat" to 4, "name" to "Dan D", "from" to "tsumeb", "to" to "oshakati", "status" to "paid", "code" to "DDDDDD", "tail" to "YYYYYYYY"))))
    private fun res(t: JSONObject, c: String) = Tickets.offline(t, c).str("result")

    @Before fun clean() { Store.open(app); Store.signOut(); Practice.reset(); Alarm.answer(Alarm.State.HELP); Alarm.close(app) }

    @Test fun `tickets without signal`() {
        val t = trip(); val r = Tickets.offline(t, "https://bes-namibia.web.app/#/ticket/$token"); assertEquals("ok", r.str("result")); assertEquals(2, r.getJSONArray("seats").length()); Tickets.markBoarded(t, r.str("code"))
        assertEquals("already", res(t, "bes-aaaaaa ")); assertEquals("unpaid", res(t, "CCCCCC")); assertEquals("later", res(t, "DDDDDD")); assertEquals("ok", res(trip("departed"), "DDDDDD")); assertEquals("early", res(trip("open"), "AAAAAA")); assertEquals("missing", res(t, "https://x/#/ticket/ABCDEFGHJKMNPQRSTUVWX99999")); assertEquals("missing", res(t, "23456")); assertEquals("missing", res(t, ""))
    }
    @Test fun `every answer has words, and only a good ticket is green`() { for (k in listOf("ok", "already", "unpaid", "later", "early", "other", "ended", "missing", "unknown", "new")) { val a = Tickets.say(json("result" to k, "from" to "windhoek", "to" to "rundu", "seats" to JSONArray())); assertTrue(a.title.isNotEmpty()); assertEquals(k == "ok", a.tone == Tone.GOOD) } }
    @Test fun `without a connection everything is kept, also after a restart, and alarms go first`() {
        Api.site = "http://127.0.0.1:9/"; Store.session = "x"; Outbox.add("scan", json("code" to "1")); Outbox.point(json("t" to 1)); Alarm.felt(app, "t1", Felt(Kind.IMPACT, 6f, 25f), -20.0, 16.0); assertNull(Outbox.send("t1") { json("id" to "p") }); assertEquals(3, Outbox.waiting); assertTrue(Outbox.note.contains("kept")); assertTrue(Outbox.has(Alarm.now!!.ref))
        Outbox.load(); assertEquals(3, Outbox.waiting); Alarm.answer(Alarm.State.OK); Alarm.answer(Alarm.State.HELP); assertEquals(Alarm.State.OK, Alarm.now!!.state); assertEquals(4, Outbox.waiting) // the second answer does not count
    }
    @Test fun `practice answers like the server and sends nothing`() {
        Api.site = "http://127.0.0.1:9/"; Store.practice = true; fun scan(c: String) = (Api.call("scan", json("code" to "BES-PRACTICE:$c")) as JSONObject).str("result")
        assertEquals("ok", scan("ok")); assertEquals("already", scan("ok")); assertEquals("ok", scan("used")); assertEquals("already", scan("used")); assertEquals("unpaid", scan("unpaid")); assertEquals("other", scan("other")); assertEquals("unknown", scan("nonsense"))
        assertNotNull((Api.call("depart", json()) as JSONObject).optJSONObject("trip")); assertFalse((Api.call("position") as JSONObject).isNull("next")); Api.call("atStop", json("stop" to "okahandja")); Api.call("atStop", json("stop" to "otjiwarongo")); assertFalse((Api.call("position") as JSONObject).optBoolean("on"))
    }
}
