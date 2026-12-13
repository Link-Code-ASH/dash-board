package com.linkcodeash.lingolock

import android.net.Uri
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.security.SecureRandom

/**
 * Talks to HUB's Supabase project. The app only READS lingo_decks (word books and
 * the favorites/progress row); it never writes, so HUB data cannot be damaged.
 */
object Supabase {
    const val URL_BASE = "https://kjincyabqwqdmvcctsvq.supabase.co"
    const val KEY = "sb_publishable_epVTDY45ypijPec0oWnFFQ_7C4VUtdS"
    const val SITE = "https://link-code-ash.github.io/dash-board/"

    private const val FLAGS = Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP

    fun newVerifier(): String {
        val bytes = ByteArray(48)
        SecureRandom().nextBytes(bytes)
        return Base64.encodeToString(bytes, FLAGS)
    }

    fun challenge(verifier: String): String =
        Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII)), FLAGS)

    /** HUB page that starts Google sign-in and hands the code back to this app. */
    fun loginUri(challenge: String): Uri = Uri.parse(SITE + "lingo-app-login.html?c=" + Uri.encode(challenge))

    fun exchange(prefs: Prefs, code: String) {
        val verifier = prefs.verifier ?: throw IOException("로그인을 처음부터 다시 시작해 주세요.")
        val body = JSONObject().put("auth_code", code).put("code_verifier", verifier).toString()
        val (status, text) = request("POST", "/auth/v1/token?grant_type=pkce", body, null)
        if (status !in 200..299) throw IOException("로그인 실패 ($status)")
        save(prefs, JSONObject(text))
        prefs.verifier = null
    }

    private fun save(prefs: Prefs, json: JSONObject) {
        prefs.accessToken = json.getString("access_token")
        prefs.refreshToken = json.getString("refresh_token")
        val expiresIn = json.optLong("expires_in", 3600L)
        prefs.expiresAt = System.currentTimeMillis() + expiresIn * 1000L
        json.optJSONObject("user")?.optString("email")?.takeIf { it.isNotEmpty() }?.let { prefs.email = it }
    }

    @Synchronized
    fun token(prefs: Prefs): String {
        val access = prefs.accessToken
        if (access != null && System.currentTimeMillis() < prefs.expiresAt - 60_000L) return access
        val refresh = prefs.refreshToken ?: throw IOException("로그인이 필요해요.")
        val (status, text) = request("POST", "/auth/v1/token?grant_type=refresh_token",
            JSONObject().put("refresh_token", refresh).toString(), null)
        if (status == 400 || status == 401) { prefs.signOut(); throw IOException("로그인이 만료됐어요. 다시 로그인해 주세요.") }
        if (status !in 200..299) throw IOException("서버 연결 실패 ($status)")
        save(prefs, JSONObject(text))
        return prefs.accessToken!!
    }

    /** Cheap check first (ids + revisions only); full rows only when something changed. */
    fun refreshDecks(prefs: Prefs): Boolean {
        val token = token(prefs)
        val (s1, revText) = request("GET", "/rest/v1/lingo_decks?select=deck_id,revision&order=deck_id", null, token)
        if (s1 !in 200..299) throw IOException("단어장을 불러오지 못했어요 ($s1)")
        val revisions = JSONArray(revText).toString()
        prefs.lastFetch = System.currentTimeMillis()
        if (revisions == prefs.revisions && prefs.decks != null) return false
        val (s2, rows) = request("GET", "/rest/v1/lingo_decks?select=deck_id,revision,payload&order=deck_id", null, token)
        if (s2 !in 200..299) throw IOException("단어장을 불러오지 못했어요 ($s2)")
        JSONArray(rows) // validate before saving
        prefs.decks = rows
        prefs.revisions = revisions
        return true
    }

    private fun request(method: String, path: String, body: String?, token: String?): Pair<Int, String> {
        val conn = URL(URL_BASE + path).openConnection() as HttpURLConnection
        try {
            conn.requestMethod = method
            conn.connectTimeout = 15_000
            conn.readTimeout = 20_000
            conn.setRequestProperty("apikey", KEY)
            conn.setRequestProperty("Accept", "application/json")
            if (token != null) conn.setRequestProperty("Authorization", "Bearer $token")
            if (body != null) {
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json")
                conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            }
            val status = conn.responseCode
            val stream = if (status in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            return status to text
        } finally {
            conn.disconnect()
        }
    }
}
