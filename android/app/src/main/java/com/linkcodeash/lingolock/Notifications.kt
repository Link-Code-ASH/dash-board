package com.linkcodeash.lingolock

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent

object Notifications {
    const val WATCH_ID = 1
    private const val STOPPED_ID = 2
    private const val WATCH = "watch"
    private const val ALERT = "alert"

    private fun channels(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        nm.createNotificationChannel(NotificationChannel(WATCH, "잠금화면 단어 실행 중", NotificationManager.IMPORTANCE_MIN).apply {
            setShowBadge(false); setSound(null, null); enableVibration(false)
        })
        nm.createNotificationChannel(NotificationChannel(ALERT, "잠금화면 단어 알림", NotificationManager.IMPORTANCE_DEFAULT).apply {
            setSound(null, null); enableVibration(false)
        })
    }

    private fun openApp(context: Context) = PendingIntent.getActivity(
        context, 0, Intent(context, SettingsActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    private fun action(context: Context, action: String, code: Int) = PendingIntent.getBroadcast(
        context, code, Intent(context, ActionReceiver::class.java).setAction(action),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    fun watch(context: Context): Notification {
        channels(context)
        val prefs = Prefs(context)
        val paused = System.currentTimeMillis() < prefs.pauseUntil
        val text = if (paused) "오늘은 쉬는 중이에요. 내일 다시 떠요." else "화면을 켜면 단어 ${prefs.count}개가 떠요."
        return Notification.Builder(context, WATCH)
            .setSmallIcon(R.drawable.ic_notify)
            .setContentTitle("잠금화면 단어 켜짐")
            .setContentText(text)
            .setContentIntent(openApp(context))
            .setOngoing(true)
            .setShowWhen(false)
            .addAction(Notification.Action.Builder(null, if (paused) "다시 켜기" else "오늘은 쉬기",
                action(context, if (paused) ActionReceiver.RESUME else ActionReceiver.PAUSE, 1)).build())
            .addAction(Notification.Action.Builder(null, "끄기", action(context, ActionReceiver.OFF, 2)).build())
            .build()
    }

    fun refreshWatch(context: Context) {
        try {
            if (!Prefs(context).enabled) return
            context.getSystemService(NotificationManager::class.java)?.notify(WATCH_ID, watch(context))
        } catch (_: Throwable) { }
    }

    fun showStopped(context: Context) {
        try {
            channels(context)
            val n = Notification.Builder(context, ALERT)
                .setSmallIcon(R.drawable.ic_notify)
                .setContentTitle("잠금화면 단어를 껐어요")
                .setContentText("오류가 반복돼서 안전하게 껐어요. 앱에서 다시 켤 수 있어요.")
                .setContentIntent(openApp(context))
                .setAutoCancel(true)
                .build()
            context.getSystemService(NotificationManager::class.java)?.notify(STOPPED_ID, n)
        } catch (_: Throwable) { }
    }
}
