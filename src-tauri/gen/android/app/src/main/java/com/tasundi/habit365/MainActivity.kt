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
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.util.Base64
import java.io.File
import java.io.ByteArrayOutputStream
import android.media.MediaRecorder
import android.view.WindowManager.LayoutParams
import androidx.biometric.BiometricPrompt
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions

class MainActivity : TauriActivity() {
  private var browser: WebView? = null
  private val alarms = mutableMapOf<String,Long>()
  private var requested = false
  private var recorder:MediaRecorder?=null
  private var jump=""
  private val memo get()=File(cacheDir,"memo.m4a")
  private fun stopMemo(){
    val rec=recorder?:return
    recorder=null
    try{
      rec.stop()
      emit("reboot-media","data:audio/mp4;base64,"+Base64.encodeToString(memo.readBytes(),Base64.NO_WRAP))
    }catch(_:Exception){emit("tasundi-info","Voice note too short.")}
    finally{rec.release();memo.delete();emit("reboot-record","off")}
  }
  override fun onStop(){stopMemo();super.onStop()}
  override fun onNewIntent(intent:Intent){
    super.onNewIntent(intent)
    jump=intent.getStringExtra("quick")?:""
    emit("reboot-shortcut","")
  }
  private fun photo(raw:ByteArray){
    try{
      val opts=BitmapFactory.Options().apply{inJustDecodeBounds=true}
      BitmapFactory.decodeByteArray(raw,0,raw.size,opts)
      while(maxOf(opts.outWidth,opts.outHeight)/opts.inSampleSize.coerceAtLeast(1)>2400)
        opts.inSampleSize=opts.inSampleSize.coerceAtLeast(1)*2
      opts.inJustDecodeBounds=false
      val img=requireNotNull(BitmapFactory.decodeByteArray(raw,0,raw.size,opts))
      val angle=androidx.exifinterface.media.ExifInterface(raw.inputStream()).rotationDegrees
      val result=Bitmap.createBitmap(img,0,0,img.width,img.height,Matrix().apply{postRotate(angle.toFloat())},true)
      val stream=ByteArrayOutputStream()
      result.compress(Bitmap.CompressFormat.JPEG,90,stream)
      emit("reboot-media","data:image/jpeg;base64,"+Base64.encodeToString(stream.toByteArray(),Base64.NO_WRAP))
    }catch(_:Exception){emit("tasundi-info","Cannot open this photo.")}
  }
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    jump=intent.getStringExtra("quick")?:""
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
    @JavascriptInterface fun reminders(data:String){runOnUiThread{
      val old=getSharedPreferences("reminders",MODE_PRIVATE).getString("data","")?:""
      val items=JSONObject(data).getJSONArray("items")
      if(Build.VERSION.SDK_INT>=33&&old!=data&&!requested&&
        (0 until items.length()).any{items.getJSONObject(it).optString("at").isNotBlank()}&&
        checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){
        requested=true
        requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS)){}
      }
      RoutineAlarm.configure(this@MainActivity,data)
    }}
    @JavascriptInterface fun runPrefs(auto:Boolean,outline:Boolean,voice:Boolean){
      getSharedPreferences("runs-v1",MODE_PRIVATE).edit().putBoolean("auto",auto).putBoolean("outline",outline).putBoolean("voice",voice).apply()
    }
    @JavascriptInterface fun readSteps(){runOnUiThread{
      fun sample(){
        val manager=getSystemService(SENSOR_SERVICE) as android.hardware.SensorManager
        val sensor=manager.getDefaultSensor(android.hardware.Sensor.TYPE_STEP_COUNTER)
        if(sensor==null){emit("tasundi-info","Step sensor unavailable. Enter steps manually.");return}
        val listener=object:android.hardware.SensorEventListener{
          override fun onAccuracyChanged(s:android.hardware.Sensor?,n:Int){}
          override fun onSensorChanged(event:android.hardware.SensorEvent){
            manager.unregisterListener(this)
            val p=getSharedPreferences("steps",MODE_PRIVATE)
            val day=java.text.SimpleDateFormat("yyyy-MM-dd",java.util.Locale.US).format(java.util.Date())
            val value=event.values[0].toInt()
            val base=if(p.getString("day","")==day)p.getInt("base",value).coerceAtMost(value) else value
            p.edit().putString("day",day).putInt("base",base).apply()
            emit("reboot-steps",(value-base).toString())
          }
        }
        manager.registerListener(listener,sensor,android.hardware.SensorManager.SENSOR_DELAY_NORMAL)
        browser?.postDelayed({manager.unregisterListener(listener)},15000)
      }
      val perm=android.Manifest.permission.ACTIVITY_RECOGNITION
      if(Build.VERSION.SDK_INT>=29&&checkSelfPermission(perm)!=PackageManager.PERMISSION_GRANTED)
        requestPermissions(arrayOf(perm)){if(it==true)sample()} else sample()
    }}
    @JavascriptInterface fun restoreRuns(data:String){
      val history=JSONObject(data).getJSONArray("history")
      getSharedPreferences("runs-v1",MODE_PRIVATE).edit().putString("history",history.toString()).apply()
    }
    @JavascriptInterface fun shortcut():String{val next=jump;jump="";return next}
    @JavascriptInterface fun widget(text:String){RebootWidget.refresh(this@MainActivity,text)}
    @JavascriptInterface fun awake(on:Boolean){runOnUiThread{if(on)window.addFlags(LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(LayoutParams.FLAG_KEEP_SCREEN_ON)}}
    @JavascriptInterface fun protect(on:Boolean){runOnUiThread{if(on)window.addFlags(LayoutParams.FLAG_SECURE) else window.clearFlags(LayoutParams.FLAG_SECURE)}}
    @JavascriptInterface fun vibrate(){runOnUiThread{browser?.performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY)}}
    @JavascriptInterface fun biometric(){runOnUiThread{
      val prompt=BiometricPrompt(this@MainActivity,androidx.core.content.ContextCompat.getMainExecutor(this@MainActivity),object:BiometricPrompt.AuthenticationCallback(){
        override fun onAuthenticationSucceeded(result:BiometricPrompt.AuthenticationResult){emit("reboot-unlocked","ok")}
        override fun onAuthenticationError(code:Int,msg:CharSequence){emit("tasundi-info",msg.toString())}
      })
      prompt.authenticate(BiometricPrompt.PromptInfo.Builder().setTitle("Unlock Tasundi diary").setNegativeButtonText("Use PIN").build())
    }}
    @JavascriptInterface fun media(type:String){runOnUiThread{
      if(type=="stop"){stopMemo();return@runOnUiThread}
      if(type=="gallery"){
        launchActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE)){res->
          val uri=res?.data?.data?:return@launchActivityForResult
          thread{try{contentResolver.openInputStream(uri)?.use{photo(it.readBytes())}}catch(_:Exception){emit("tasundi-info","Image unavailable.")}}
        }
        return@runOnUiThread
      }
      val permission=if(type=="voice")android.Manifest.permission.RECORD_AUDIO else android.Manifest.permission.CAMERA
      fun begin(){
        if(type=="voice"){
          if(recorder!=null)return
          try{
            val rec=MediaRecorder()
            recorder=rec
            rec.setAudioSource(MediaRecorder.AudioSource.MIC)
            rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            rec.setOutputFile(memo.absolutePath)
            rec.setMaxDuration(600000)
            rec.setOnInfoListener{_,code,_->if(code==MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED)stopMemo()}
            rec.prepare();rec.start();emit("reboot-record","on")
          }catch(_:Exception){recorder?.release();recorder=null;emit("tasundi-info","Microphone unavailable.")}
        }else launchActivityForResult(Intent(this@MainActivity,CaptureActivity::class.java)){result->
          if(result?.resultCode==RESULT_OK)thread{
            val file=File(cacheDir,"paper.jpg")
            try{photo(file.readBytes())}finally{file.delete()}
          }
        }
      }
      if(checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED)begin()
      else requestPermissions(arrayOf(permission)){if(it==true)begin() else emit("tasundi-info","Permission needed for this action.")}
    }}
    @JavascriptInterface fun ocr(image:String){thread{
      try{
        val bytes=Base64.decode(image.substringAfter(","),Base64.DEFAULT)
        val input=InputImage.fromBitmap(BitmapFactory.decodeByteArray(bytes,0,bytes.size),0)
        val reader=TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        reader.process(input).addOnSuccessListener{emit("reboot-text",it.text)}.addOnFailureListener{emit("reboot-text","")}.addOnCompleteListener{reader.close()}
      }catch(_:Exception){emit("reboot-text","")}
    }}
    @JavascriptInterface fun saveFile(name:String,mime:String,data:String){runOnUiThread{
      launchActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE,name)){result->
        val uri=result?.data?.data?:return@launchActivityForResult
        thread{try{
          requireNotNull(contentResolver.openOutputStream(uri,"wt")).use{it.write(Base64.decode(data.substringAfter(","),Base64.DEFAULT))}
          emit("tasundi-info","File saved.")
        }catch(_:Exception){emit("tasundi-info","Could not save file.")}}
      }
    }}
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
