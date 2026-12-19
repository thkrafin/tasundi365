package com.tasundi.habit365

import android.app.*
import android.content.*
import android.os.Build
import androidx.core.app.NotificationCompat
import org.json.JSONObject
import java.util.*

class RoutineAlarm:BroadcastReceiver(){
  companion object{
    private const val flags=PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    private fun pending(c:Context,id:String,name:String)=PendingIntent.getBroadcast(c,id.hashCode(),
      Intent(c,RoutineAlarm::class.java).putExtra("id",id).putExtra("name",name),flags)
    fun configure(c:Context,data:String){
      val saved=c.getSharedPreferences("reminders",0)
      val manager=c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      for(id in saved.getStringSet("ids",emptySet())?:emptySet())manager.cancel(pending(c,id,""))
      val ids=mutableSetOf<String>()
      val prefs=JSONObject(data)
      val list=prefs.getJSONArray("items")
      if(!prefs.optBoolean("quiet"))for(i in 0 until list.length()){
        val row=list.getJSONObject(i)
        val parts=row.optString("at").split(":")
        if(parts.size!=2||row.optBoolean("paused"))continue
        val time=Calendar.getInstance().apply{set(Calendar.HOUR_OF_DAY,parts[0].toInt());set(Calendar.MINUTE,parts[1].toInt());set(Calendar.SECOND,0);set(Calendar.MILLISECOND,0)}
        for(j in 0..28){
          val day=java.text.SimpleDateFormat("yyyy-MM-dd",Locale.US).format(time.time)
          if(time.timeInMillis>System.currentTimeMillis()&&row.getJSONArray("days").let{a->(0 until a.length()).any{a.getInt(it)==time.get(Calendar.DAY_OF_WEEK)-1}}&&
            prefs.getJSONObject("skip").optString(day).isBlank()&&!row.getJSONArray("done").toString().contains(day)){
            val id=row.getString("id")
            ids.add(id)
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,time.timeInMillis,pending(c,id,row.getString("name")))
            break
          }
          time.add(Calendar.DATE,1)
        }
      }
      saved.edit().putString("data",data).putStringSet("ids",ids).apply()
    }
  }
  override fun onReceive(c:Context,i:Intent){
    val id=i.getStringExtra("id")?:return
    val name=i.getStringExtra("name")?:return
    val manager=requireNotNull(c.getSystemService(NotificationManager::class.java))
    if(i.action=="later"){
      manager.cancel(id.hashCode())
      requireNotNull(c.getSystemService(AlarmManager::class.java)).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,System.currentTimeMillis()+600000,pending(c,id,name))
      return
    }
    val data=c.getSharedPreferences("reminders",0).getString("data",null)?:return
    configure(c,data)
    if(Build.VERSION.SDK_INT>=26)manager.createNotificationChannel(NotificationChannel("routines","Routines",NotificationManager.IMPORTANCE_DEFAULT))
    val later=PendingIntent.getBroadcast(c,id.hashCode(),Intent(c,RoutineAlarm::class.java).setAction("later").putExtra("id",id).putExtra("name",name),flags)
    val open=PendingIntent.getActivity(c,300,Intent(c,MainActivity::class.java).putExtra("quick","tasks"),flags)
    manager.notify(id.hashCode(),NotificationCompat.Builder(c,"routines").setContentTitle(name).setContentText("Tasundi 365")
      .setSmallIcon(android.R.drawable.ic_lock_idle_alarm).setContentIntent(open).setAutoCancel(true)
      .addAction(0,"Tasks",open).addAction(0,"In 10 min",later).build())
  }
}
