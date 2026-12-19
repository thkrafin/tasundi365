package com.tasundi.habit365

import android.app.*
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.*
import android.os.*
import androidx.core.app.NotificationCompat
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.*

// Location fixes are only held in memory. A process restart restores a paused
// summary, never a line from the previous location to the next one.
class RunService:Service(), LocationListener {
  companion object {
    private const val channel="run-tracking"
    private const val notificationId=36511
    @Volatile private var live=false
    @Volatile private var accuracy=0f
    @Volatile private var lastFix=0L
    @Volatile private var message=""
    @Volatile private var speed=0f
    @Volatile private var still=false
    private fun prefs(c:Context)=c.getSharedPreferences("runs-v1",MODE_PRIVATE)
    private fun elapsed(row:JSONObject):Long {
      val base=row.optLong("elapsed")
      val tick=row.optLong("tick")
      return base+if(live&&!still&&tick>0)(SystemClock.elapsedRealtime()-tick).coerceAtLeast(0) else 0
    }
    fun snapshot(c:Context):String {
      val p=prefs(c)
      val row=JSONObject(p.getString("current","{}")!!)
      val fresh=live&&SystemClock.elapsedRealtime()-lastFix<12000
      val manager=c.getSystemService(LOCATION_SERVICE) as LocationManager
      return row.put("elapsed",elapsed(row)).put("live",live)
        .put("speed",if(fresh)speed else 0f).put("still",still)
        .put("accuracy",if(fresh)accuracy else 0f).put("message",message)
        .put("gps",manager.isProviderEnabled(LocationManager.GPS_PROVIDER))
        .put("allowed",c.checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED)
        .put("history",JSONArray(p.getString("history","[]"))).toString()
    }
    fun finish(c:Context,save:Boolean){
      if(live)return
      val p=prefs(c)
      val row=JSONObject(p.getString("current","{}")!!)
      val edit=p.edit().remove("current")
      if(save&&row.optLong("start")>0){
        row.remove("tick")
        val list=JSONArray(p.getString("history","[]"))
        list.put(row)
        edit.putString("history",list.toString())
      }
      edit.apply()
      message=""
    }
  }
  private lateinit var manager:LocationManager
  private lateinit var row:JSONObject
  private var anchor:Location?=null
  private var lastGps=0L
  private var lastWrite=0L
  private var stoppedAt=0L
  private var speech:android.speech.tts.TextToSpeech?=null
  private val clock=Handler(Looper.getMainLooper())
  private val update=object:Runnable{
    override fun run(){
      if(!live)return
      checkpoint()
      getSystemService(NotificationManager::class.java).notify(notificationId,note())
      clock.postDelayed(this,5000)
    }
  }
  override fun onBind(intent:Intent?)=null
  private fun note():Notification{
    val open=PendingIntent.getActivity(this,11,Intent(this,MainActivity::class.java),PendingIntent.FLAG_IMMUTABLE)
    val pause=PendingIntent.getService(this,12,Intent(this,RunService::class.java).setAction("pause"),PendingIntent.FLAG_IMMUTABLE)
    val seconds=elapsed(row)/1000
    val label=if(still)"Auto-paused" else if(SystemClock.elapsedRealtime()-lastFix>12000||accuracy==0f)"Finding GPS" else "Tracking"
    return NotificationCompat.Builder(this,channel).setSmallIcon(android.R.drawable.ic_menu_mylocation)
      .setContentTitle("Tasundi 365 · $label").setContentIntent(open)
      .setContentText("${row.optDouble("meters",0.0).roundToInt()} m · ${seconds/60}:${(seconds%60).toString().padStart(2,'0')}")
      .addAction(0,"Pause",pause).setOnlyAlertOnce(true).setOngoing(true).build()
  }
  private fun checkpoint(){
    val now=SystemClock.elapsedRealtime()
    row.put("elapsed",elapsed(row)).put("tick",now)
    prefs(this).edit().putString("current",row.toString()).apply()
    lastWrite=now
  }
  @android.annotation.SuppressLint("MissingPermission")
  override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int{
    if(intent?.action=="pause"){stopSelf();return START_NOT_STICKY}
    if(live)return START_NOT_STICKY
    manager=getSystemService(LOCATION_SERVICE) as LocationManager
    val prefs=prefs(this)
    row=JSONObject(prefs.getString("current","{}")!!)
    if(!row.has("start"))row.put("start",System.currentTimeMillis()).put("meters",0.0)
      .put("assisted",intent?.getBooleanExtra("assisted",false)==true)
      .put("auto",prefs.getBoolean("auto",false)).put("outline",prefs.getBoolean("outline",false))
    if(prefs.getBoolean("voice",false))speech=android.speech.tts.TextToSpeech(this){status->
      if(status==android.speech.tts.TextToSpeech.SUCCESS){
        val local=speech?.voices?.firstOrNull{!it.isNetworkConnectionRequired&&it.locale.language=="en"}
        if(local!=null)speech?.voice=local else {speech?.shutdown();speech=null}
      }
    }
    row.put("tick",SystemClock.elapsedRealtime())
    accuracy=0f;lastFix=0;message=""
    if(Build.VERSION.SDK_INT>=26)getSystemService(NotificationManager::class.java)
      .createNotificationChannel(NotificationChannel(channel,"Running distance",NotificationManager.IMPORTANCE_LOW))
    try{
      startForeground(notificationId,note())
      if(!manager.isProviderEnabled(LocationManager.GPS_PROVIDER)){
        message="Turn on phone location and try again."
        stopSelf();return START_NOT_STICKY
      }
      manager.requestLocationUpdates(LocationManager.GPS_PROVIDER,1000L,0f,this)
      if(row.optBoolean("assisted")){
        val extra=if(Build.VERSION.SDK_INT>=31&&manager.allProviders.contains(LocationManager.FUSED_PROVIDER))
          LocationManager.FUSED_PROVIDER else LocationManager.NETWORK_PROVIDER
        if(manager.allProviders.contains(extra))runCatching{manager.requestLocationUpdates(extra,1500L,0f,this)}
      }
      live=true
      update.run()
    }catch(_:Exception){
      message="Tracking unavailable. Check precise location permission and GPS."
      stopSelf()
    }
    return START_NOT_STICKY
  }
  override fun onLocationChanged(fix:Location){
    if(!live||!fix.hasAccuracy()||!fix.accuracy.isFinite()||fix.accuracy<=0)return
    val now=SystemClock.elapsedRealtime()
    val stamp=fix.elapsedRealtimeNanos/1000000
    if(now-stamp !in 0..8000L||stamp<=lastFix)return
    val gps=fix.provider==LocationManager.GPS_PROVIDER
    if(!gps&&lastGps>0&&stamp-lastGps<5000)return
    if(fix.accuracy>25f){
      if(now-lastFix>=12000)message="Weak signal. Move outdoors for a clearer fix."
      return
    }
    if(gps)lastGps=stamp
    accuracy=fix.accuracy;lastFix=stamp;message=""
    speed=if(fix.hasSpeed()&&fix.speed.isFinite())fix.speed else 0f
    if(row.optBoolean("auto")&&fix.hasSpeed()){
      if(speed<0.5f){
        if(stoppedAt==0L)stoppedAt=now
        if(!still&&now-stoppedAt>=5000){checkpoint();still=true;anchor=null}
        if(still)return
      }else{
        stoppedAt=0
        if(still){checkpoint();still=false;anchor=null}
      }
    }
    val old=anchor
    val seconds=if(old==null)0.0 else (fix.elapsedRealtimeNanos-old.elapsedRealtimeNanos)/1e9
    if(old==null||seconds>25||old.provider!=fix.provider){anchor=Location(fix);return}
    val delta=old.distanceTo(fix).toDouble()
    if(seconds<=0||!delta.isFinite()||delta>seconds*11+3)return
    // Ignore small stationary jitter. Keep the last accepted point so that
    // several short running steps accumulate into a measurable segment.
    if(fix.hasSpeed()&&fix.speed<0.45f&&delta<fix.accuracy*1.5)return
    if(delta<max(2.5,max(old.accuracy,fix.accuracy)*0.65))return
    val meters=row.optDouble("meters",0.0)+delta
    row.put("meters",meters)
    val splits=row.optJSONArray("splits")?:JSONArray()
    if(meters>=(splits.length()+1)*1000){
      val whenCrossed=elapsed(row)-((meters%1000)/delta*seconds*1000).toLong()
      row.put("splits",splits.put(whenCrossed))
      runCatching{
        val v=requireNotNull(getSystemService(Vibrator::class.java))
        if(Build.VERSION.SDK_INT>=26)v.vibrate(VibrationEffect.createOneShot(280,VibrationEffect.DEFAULT_AMPLITUDE))
        speech?.speak("${splits.length()} kilometers",android.speech.tts.TextToSpeech.QUEUE_FLUSH,null,"km")
      }
    }
    if(row.optBoolean("outline")){
      val path=row.optJSONArray("path")?:JSONArray().put(JSONArray().put(0).put(0))
      val angle=Math.toRadians(old.bearingTo(fix).toDouble())
      val last=path.getJSONArray(path.length()-1)
      path.put(JSONArray().put(last.getDouble(0)+sin(angle)*delta).put(last.getDouble(1)-cos(angle)*delta))
      row.put("path",path)
    }
    anchor=Location(fix)
    if(now-lastWrite>=500)checkpoint()
  }
  override fun onProviderDisabled(provider:String){
    if(provider==LocationManager.GPS_PROVIDER){anchor=null;accuracy=0f;message="GPS is off. Enable phone location."}
  }
  override fun onProviderEnabled(provider:String){}
  @Deprecated("Legacy Android callback")
  override fun onStatusChanged(provider:String?,status:Int,extras:Bundle?){}
  override fun onDestroy(){
    clock.removeCallbacks(update)
    if(::manager.isInitialized)manager.removeUpdates(this)
    if(live)checkpoint()
    live=false;accuracy=0f;lastFix=0;anchor=null;still=false;speed=0f
    speech?.shutdown()
    stopForeground(STOP_FOREGROUND_REMOVE)
    super.onDestroy()
  }
}
