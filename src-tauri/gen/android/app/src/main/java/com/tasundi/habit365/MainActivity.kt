package com.tasundi.habit365

import android.os.Bundle
import android.os.Build
import android.webkit.WebView
import android.webkit.JavascriptInterface
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Vibrator
import android.os.VibrationEffect
import android.media.RingtoneManager
import androidx.core.app.NotificationCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONArray
import org.json.JSONObject
import kotlin.concurrent.thread
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  private var browser: WebView? = null
  private val alarms = mutableMapOf<String,Long>()
  private var requested = false
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    val root = requireNotNull(findViewById<android.view.View>(android.R.id.content))
    ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
      val safe = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
      v.setPadding(safe.left, safe.top, safe.right, safe.bottom)
      WindowInsetsCompat.CONSUMED
    }
    ViewCompat.requestApplyInsets(root)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    browser = webView
    webView.addJavascriptInterface(Device(), "TasundiDevice")
  }

  private fun emit(name:String, detail:String) = runOnUiThread {
    browser?.evaluateJavascript("window.dispatchEvent(new CustomEvent('$name',{detail:${JSONObject.quote(detail)}}))", null)
  }

  private fun operation(id:String, title:String):PendingIntent {
    val intent=Intent(this,TimerReceiver::class.java).apply {
      data=Uri.Builder().scheme("tasundi").authority("timer").appendPath(id).build()
      putExtra("title",title)
    }
    return PendingIntent.getBroadcast(this,0,intent,PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  inner class Device {
    @JavascriptInterface fun runState():String = RunService.snapshot(this@MainActivity)
    @JavascriptInterface fun runAction(action:String, assisted:Boolean) {
      runOnUiThread {
        val activity=this@MainActivity
        if(action=="settings"){
          startActivity(Intent(android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS))
          return@runOnUiThread
        }
        if(action=="permissions"){
          startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:$packageName")))
          return@runOnUiThread
        }
        if(action=="save"||action=="discard"){
          RunService.finish(activity,action=="save")
          return@runOnUiThread
        }
        if(action=="pause"){
          stopService(Intent(activity,RunService::class.java))
          return@runOnUiThread
        }
        if(action!="start"&&action!="resume")return@runOnUiThread
        fun launch(){
          try{
            val intent=Intent(activity,RunService::class.java).putExtra("assisted",assisted)
            if(Build.VERSION.SDK_INT>=26)startForegroundService(intent) else startService(intent)
          }catch(_:Exception){emit("tasundi-info","Could not start tracking. Keep Tasundi 365 open and try again.")}
        }
        val fine=android.Manifest.permission.ACCESS_FINE_LOCATION
        if(checkSelfPermission(fine)!=PackageManager.PERMISSION_GRANTED){
          requestPermissions(arrayOf(fine,android.Manifest.permission.ACCESS_COARSE_LOCATION)){ _ ->
            if(checkSelfPermission(fine)==PackageManager.PERMISSION_GRANTED)launch()
            else emit("tasundi-info","Allow precise location while using the app to measure your run.")
          }
        }else launch()
      }
    }
    @JavascriptInterface fun schedule(raw:String, ask:Boolean) {
      runOnUiThread {
        if (ask && Build.VERSION.SDK_INT>=33 && !requested && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED) {
          requested=true
          requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS)) { granted ->
            if (granted!=true) emit("tasundi-info","Background alerts are off. Timers still run.")
          }
        }
        try {
          val manager=requireNotNull(getSystemService(AlarmManager::class.java))
          val array=JSONArray(raw)
          val keep=mutableSetOf<String>()
          for(i in 0 until array.length()){
            val row=array.getJSONObject(i)
            val id=row.getString("id")
            val end=row.getLong("deadline")
            if(end<=System.currentTimeMillis()) continue
            keep.add(id)
            if(alarms[id]==end) continue
            val pending=operation(id,row.getString("title"))
            if(Build.VERSION.SDK_INT<31 || manager.canScheduleExactAlarms())
              manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,end,pending)
            else manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,end,pending)
            alarms[id]=end
          }
          for(id in alarms.keys.toList()) if(id !in keep){
            if (hasWindowFocus() || (alarms[id] ?: 0L)>System.currentTimeMillis()) manager.cancel(operation(id,""))
            alarms.remove(id)
          }
        } catch(e:Exception){emit("tasundi-info","Android could not schedule a background alert.")}
      }
    }

    @JavascriptInterface fun alertNow() {
      runOnUiThread {
        try {
          val vibrator=requireNotNull(getSystemService(Vibrator::class.java))
          if(Build.VERSION.SDK_INT>=26) vibrator.vibrate(VibrationEffect.createOneShot(250,VibrationEffect.DEFAULT_AMPLITUDE))
          else vibrator.vibrate(250)
          RingtoneManager.getRingtone(this@MainActivity,RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION))?.play()
        } catch(_:Exception){}
      }
    }

    @JavascriptInterface fun exportJson(raw:String) {
      runOnUiThread {
        val intent=Intent(Intent.ACTION_CREATE_DOCUMENT).apply{
          addCategory(Intent.CATEGORY_OPENABLE);type="application/json"
          putExtra(Intent.EXTRA_TITLE,"Tasundi365-${System.currentTimeMillis()}.json")
        }
        launchActivityForResult(intent) { result ->
          val uri=result?.data?.data
          if(result?.resultCode==RESULT_OK && uri!=null) thread {
            try {
              requireNotNull(contentResolver.openOutputStream(uri,"wt")).bufferedWriter().use{it.write(raw)}
              emit("tasundi-info","Backup saved.")
            } catch(_:Exception){emit("tasundi-info","Backup failed. Choose another location.")}
          }
        }
      }
    }
    @JavascriptInterface fun importJson(){
      runOnUiThread {
        val intent=Intent(Intent.ACTION_OPEN_DOCUMENT).apply{addCategory(Intent.CATEGORY_OPENABLE);type="*/*"}
        launchActivityForResult(intent) { result ->
          val uri=result?.data?.data
          if(result?.resultCode==RESULT_OK && uri!=null) thread {
            try {
              val raw=requireNotNull(contentResolver.openInputStream(uri)).bufferedReader().use{it.readText()}
              emit("tasundi-import",raw)
            } catch(_:Exception){emit("tasundi-info","Backup file could not be read.")}
          }
        }
      }
    }
  }
}

class TimerReceiver:BroadcastReceiver(){
  override fun onReceive(context:Context,intent:Intent){
    if(Build.VERSION.SDK_INT>=33 && context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return
    val manager=requireNotNull(context.getSystemService(NotificationManager::class.java))
    val channel="tasundi-timers"
    if(Build.VERSION.SDK_INT>=26)manager.createNotificationChannel(NotificationChannel(channel,"Habit timers",NotificationManager.IMPORTANCE_HIGH).apply{enableVibration(true)})
    val open=PendingIntent.getActivity(context,0,Intent(context,MainActivity::class.java),PendingIntent.FLAG_IMMUTABLE)
    val note=NotificationCompat.Builder(context,channel).setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
      .setContentTitle(intent.getStringExtra("title")?:"Tasundi 365").setContentText("Timer finished")
      .setDefaults(NotificationCompat.DEFAULT_ALL).setPriority(NotificationCompat.PRIORITY_HIGH)
      .setContentIntent(open).setAutoCancel(true).build()
    manager.notify(intent.data.toString().hashCode(),note)
  }
}
