package com.linkcodeash.lingolock

import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

/** Keeps a screen-on listener alive. SCREEN_ON can only be received by a running app. */
class WatchService : Service() {
    private var registered = false

    private val receiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            when (intent.action) {
                Intent.ACTION_SCREEN_ON -> Trigger.maybeShow(context)
                Intent.ACTION_USER_PRESENT -> Sync.maybeRefresh(context)
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        try {
            val notification = Notifications.watch(this)
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(Notifications.WATCH_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            } else {
                startForeground(Notifications.WATCH_ID, notification)
            }
            val filter = IntentFilter().apply {
                addAction(Intent.ACTION_SCREEN_ON)
                addAction(Intent.ACTION_USER_PRESENT)
            }
            if (Build.VERSION.SDK_INT >= 33) registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
            else registerReceiver(receiver, filter)
            registered = true
        } catch (_: Throwable) {
            stopSelf()
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!Prefs(this).enabled) {
            stopSelf()
            return START_NOT_STICKY
        }
        return START_STICKY
    }

    override fun onDestroy() {
        if (registered) try { unregisterReceiver(receiver) } catch (_: Throwable) { }
        registered = false
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        fun start(context: Context) {
            try { context.startForegroundService(Intent(context, WatchService::class.java)) } catch (_: Throwable) { }
        }

        fun stop(context: Context) {
            try { context.stopService(Intent(context, WatchService::class.java)) } catch (_: Throwable) { }
        }
    }
}
