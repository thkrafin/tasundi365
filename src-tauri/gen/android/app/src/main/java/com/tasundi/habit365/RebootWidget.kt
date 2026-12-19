package com.tasundi.habit365

import android.app.PendingIntent
import android.appwidget.*
import android.content.*
import android.widget.RemoteViews

class RebootWidget:AppWidgetProvider(){
  override fun onUpdate(context:Context,manager:AppWidgetManager,ids:IntArray){refresh(context,null)}
  companion object{
    fun refresh(c:Context,text:String?){
      val prefs=c.getSharedPreferences("widget",0)
      val day=java.text.SimpleDateFormat("yyyy-MM-dd",java.util.Locale.US).format(java.util.Date())
      if(text!=null)prefs.edit().putString("day",day).putString("score",text).apply()
      val view=RemoteViews(c.packageName,R.layout.reboot_widget)
      view.setTextViewText(R.id.summary,if(prefs.getString("day","")==day)prefs.getString("score","Tasundi 365") else "Tasundi 365")
      for((id,action) in mapOf(R.id.summary to "home",R.id.scan to "scan",R.id.tasks to "tasks",R.id.note to "write",R.id.run to "run")){
        val i=Intent(c,MainActivity::class.java).putExtra("quick",action)
        view.setOnClickPendingIntent(id,PendingIntent.getActivity(c,id,i,PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
      }
      AppWidgetManager.getInstance(c).updateAppWidget(ComponentName(c,RebootWidget::class.java),view)
    }
  }
}
