package com.linkcodeash.lingolock

import android.content.Context
import android.util.JsonReader
import android.util.JsonToken
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.InputStreamReader

data class LockWord(
    val japanese: String,
    val reading: String,
    val meaning: String,
    val hanja: String,
    val example: String,
    val exampleReading: String,
    val translation: String,
    val level: Int,
    val parts: String,
) {
    fun toJson(): JSONObject = JSONObject()
        .put("j", japanese).put("r", reading).put("m", meaning).put("h", hanja)
        .put("e", example).put("er", exampleReading).put("t", translation)
        .put("l", level).put("p", parts)

    companion object {
        fun fromJson(o: JSONObject) = LockWord(
            o.optString("j"), o.optString("r"), o.optString("m"), o.optString("h"),
            o.optString("e"), o.optString("er"), o.optString("t"), o.optInt("l", 0), o.optString("p"),
        )
    }
}

data class Source(val id: String, val name: String, val count: Int)

/**
 * Turns the selected HUB sources into a small file of cards (lock_words.json).
 * The lock screen only ever reads that small file: no network, no big dictionary.
 */
object WordStore {
    const val FAVORITES = "favorites"
    private const val POOL = "pool"
    private const val FILE = "lock_words.json"

    // Same as HUB: builtinId = `word:${JSON.stringify([japanese.trim(), reading.trim()])}`
    fun builtinId(japanese: String, reading: String) =
        "word:[" + jsString(japanese.trim()) + "," + jsString(reading.trim()) + "]"

    private fun jsString(s: String): String {
        val sb = StringBuilder(s.length + 2).append('"')
        for (c in s) {
            when (c) {
                '"' -> sb.append("\\\"")
                '\\' -> sb.append("\\\\")
                '\b' -> sb.append("\\b")
                '\u000C' -> sb.append("\\f")
                '\n' -> sb.append("\\n")
                '\r' -> sb.append("\\r")
                '\t' -> sb.append("\\t")
                else -> if (c < ' ') sb.append(String.format("\\u%04x", c.code)) else sb.append(c)
            }
        }
        return sb.append('"').toString()
    }

    private fun rows(prefs: Prefs): List<JSONObject> {
        val text = prefs.decks ?: return emptyList()
        return try {
            val array = JSONArray(text)
            (0 until array.length()).mapNotNull { array.optJSONObject(it)?.optJSONObject("payload") }
        } catch (_: Exception) { emptyList() }
    }

    private fun favoriteIds(rows: List<JSONObject>): Pair<Set<String>, List<JSONObject>> {
        val ids = LinkedHashSet<String>()
        val stored = ArrayList<JSONObject>()
        for (deck in rows) {
            if (deck.optString("kind") == "progress") {
                val progress = deck.optJSONObject("progress") ?: continue
                val keys = progress.keys()
                while (keys.hasNext()) {
                    val id = keys.next()
                    if (progress.optJSONObject(id)?.optBoolean("f", false) == true) ids.add(id)
                }
            } else if (deck.optString("kind") != "book") {
                val words = deck.optJSONArray("words") ?: continue
                for (i in 0 until words.length()) {
                    val w = words.optJSONObject(i) ?: continue
                    if (w.optBoolean("favorite", false)) stored.add(w)
                }
            }
        }
        return ids to stored
    }

    private fun isLiveBook(deck: JSONObject) = deck.optString("kind") == "book" && !deck.optBoolean("deleted", false)

    fun sources(prefs: Prefs): List<Source> {
        val rows = rows(prefs)
        if (rows.isEmpty()) return emptyList()
        val (ids, stored) = favoriteIds(rows)
        val list = ArrayList<Source>()
        list.add(Source(FAVORITES, "즐겨찾기 (별표 단어)", ids.size + stored.size))
        rows.filter(::isLiveBook).sortedBy { it.optString("name") }.forEach {
            list.add(Source(it.optString("id"), it.optString("name"), it.optJSONArray("items")?.length() ?: 0))
        }
        return list
    }

    /** Rebuilds the card file for the selected sources. Returns the number of cards. */
    @Synchronized
    fun rebuild(context: Context, prefs: Prefs): Int {
        val rows = rows(prefs)
        val selected = prefs.sources
        val decksById = rows.associateBy { it.optString("id") }
        val needBuiltin = LinkedHashSet<String>()
        val order = ArrayList<Any>() // String = builtin id, LockWord = ready word

        if (FAVORITES in selected) {
            val (ids, stored) = favoriteIds(rows)
            ids.forEach { needBuiltin.add(it); order.add(it) }
            stored.forEach { order.add(fromStored(it)) }
        }
        for (deck in rows) {
            if (!isLiveBook(deck) || deck.optString("id") !in selected) continue
            val items = deck.optJSONArray("items") ?: continue
            for (i in 0 until items.length()) {
                val key = items.optJSONObject(i)?.optString("id") ?: continue
                val pair = try { JSONArray(key) } catch (_: Exception) { continue }
                val deckId = pair.optString(0)
                val wordId = pair.optString(1)
                val storedWord = decksById[deckId]?.optJSONArray("words")?.let { words ->
                    (0 until words.length()).mapNotNull { words.optJSONObject(it) }.firstOrNull { it.optString("id") == wordId }
                }
                when {
                    storedWord != null -> order.add(fromStored(storedWord))
                    deckId == POOL && wordId.startsWith("word:") -> { needBuiltin.add(wordId); order.add(wordId) }
                }
            }
        }

        val builtin = readBuiltin(context, needBuiltin)
        val seen = HashSet<String>()
        val out = JSONArray()
        for (entry in order) {
            val word = when (entry) {
                is LockWord -> entry
                is String -> builtin[entry]
                else -> null
            } ?: continue
            if (word.japanese.isBlank() || word.meaning.isBlank()) continue
            if (!seen.add(word.japanese + "\u0000" + word.reading)) continue
            out.put(word.toJson())
        }
        val file = File(context.filesDir, FILE)
        val tmp = File(context.filesDir, "$FILE.tmp")
        tmp.writeText(out.toString(), Charsets.UTF_8)
        if (!tmp.renameTo(file)) { file.delete(); tmp.renameTo(file) }
        return out.length()
    }

    fun loadLockWords(context: Context): List<LockWord> {
        val file = File(context.filesDir, FILE)
        if (!file.exists()) return emptyList()
        val array = JSONArray(file.readText(Charsets.UTF_8))
        return (0 until array.length()).mapNotNull { array.optJSONObject(it)?.let(LockWord::fromJson) }
    }

    fun lockWordCount(context: Context): Int = try { loadLockWords(context).size } catch (_: Exception) { 0 }

    fun hasLockWords(context: Context): Boolean {
        val file = File(context.filesDir, FILE)
        return file.exists() && file.length() > 4
    }

    private fun list(value: Any?): String = when (value) {
        is JSONArray -> (0 until value.length()).map { value.optString(it) }.filter { it.isNotBlank() }.joinToString(" · ")
        is String -> value.split(";").filter { it.isNotBlank() }.joinToString(" · ")
        else -> ""
    }

    private fun fromStored(w: JSONObject) = LockWord(
        w.optString("japanese"), w.optString("reading"), w.optString("meaning"), w.optString("hanja"),
        w.optString("example"), w.optString("exampleReading"), w.optString("translation"),
        w.optInt("level", 0), list(w.opt("partsOfSpeech")),
    )

    /** Streams the built-in dictionary and keeps only the requested words. */
    private fun readBuiltin(context: Context, needed: Set<String>): Map<String, LockWord> {
        val out = HashMap<String, LockWord>()
        if (needed.isEmpty()) return out
        context.assets.open("words.json").use { input ->
            JsonReader(InputStreamReader(BufferedInputStream(input, 64 * 1024), Charsets.UTF_8)).use { r ->
                var fields: List<String> = emptyList()
                r.beginObject()
                while (r.hasNext()) {
                    when (r.nextName()) {
                        "fields" -> {
                            val f = ArrayList<String>()
                            r.beginArray(); while (r.hasNext()) f.add(r.nextString()); r.endArray()
                            fields = f
                        }
                        "rows" -> {
                            val at = { name: String -> fields.indexOf(name) }
                            val iJ = at("japanese"); val iR = at("reading"); val iM = at("meaning")
                            val iH = at("hanja"); val iE = at("example"); val iER = at("exampleReading")
                            val iT = at("translation"); val iP = at("partsOfSpeech"); val iL = at("level")
                            r.beginArray()
                            while (r.hasNext()) {
                                val row = readRow(r)
                                if (iJ < 0 || iR < 0) continue
                                fun v(i: Int) = if (i >= 0 && i < row.size) row[i] else ""
                                val id = builtinId(v(iJ), v(iR))
                                if (id !in needed || out.containsKey(id)) continue
                                out[id] = LockWord(v(iJ), v(iR), v(iM), v(iH), v(iE), v(iER), v(iT),
                                    v(iL).toIntOrNull() ?: 0, list(v(iP)))
                            }
                            r.endArray()
                        }
                        else -> r.skipValue()
                    }
                }
                r.endObject()
            }
        }
        return out
    }

    private fun readRow(r: JsonReader): List<String> {
        val values = ArrayList<String>(12)
        r.beginArray()
        while (r.hasNext()) {
            when (r.peek()) {
                JsonToken.STRING, JsonToken.NUMBER -> values.add(r.nextString())
                JsonToken.BOOLEAN -> values.add(r.nextBoolean().toString())
                JsonToken.NULL -> { r.nextNull(); values.add("") }
                else -> { r.skipValue(); values.add("") }
            }
        }
        r.endArray()
        return values
    }
}
