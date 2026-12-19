package com.tasundi.habit365

import android.graphics.*
import android.os.Bundle
import android.view.*
import android.widget.*
import androidx.activity.ComponentActivity
import androidx.camera.core.*
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.*

class CaptureActivity:ComponentActivity(){
  private val worker=Executors.newSingleThreadExecutor()
  private var busy=false
  private var auto=false
  private var stable=0
  private var last:Rect?=null
  override fun onCreate(state:Bundle?){
    super.onCreate(state)
    window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    val root=FrameLayout(this)
    val view=PreviewView(this)
    val controls=LinearLayout(this).apply{gravity=Gravity.CENTER;setPadding(0,24,0,110);setBackgroundColor(0x99000000.toInt())}
    val hint=TextView(this).apply{setTextColor(Color.WHITE);textSize=17f;gravity=Gravity.CENTER;setPadding(10,110,10,30);setBackgroundColor(0x99000000.toInt());text="Fit the whole page in view"}
    root.addView(view)
    root.addView(hint,FrameLayout.LayoutParams(-1,-2,Gravity.TOP))
    root.addView(controls,FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM))
    setContentView(root)
    val executor=ContextCompat.getMainExecutor(this)
    val provider=ProcessCameraProvider.getInstance(this)
    provider.addListener({
      try{
        val preview=Preview.Builder().build().also{it.setSurfaceProvider(view.surfaceProvider)}
        val snap=ImageCapture.Builder().setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY).build()
        val analysis=ImageAnalysis.Builder().setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
        val cam=provider.get().bindToLifecycle(this,CameraSelector.DEFAULT_BACK_CAMERA,preview,snap,analysis)
        fun capture(){
          if(busy)return
          busy=true
          val file=File(cacheDir,"paper.jpg")
          snap.takePicture(ImageCapture.OutputFileOptions.Builder(file).build(),executor,object:ImageCapture.OnImageSavedCallback{
            override fun onImageSaved(r:ImageCapture.OutputFileResults){setResult(RESULT_OK);finish()}
            override fun onError(e:ImageCaptureException){busy=false;hint.text="Try again"}
          })
        }
        fun button(title:String,run:(Button)->Unit){
          controls.addView(Button(this).apply{text=title;isAllCaps=false;minWidth=0;setOnClickListener{run(this)}})
        }
        button("Back"){finish()}
        button("Manual"){auto=!auto;it.text=if(auto)"Auto" else "Manual";stable=0}
        button("Capture"){capture()}
        if(cam.cameraInfo.hasFlashUnit())button("Flash"){cam.cameraControl.enableTorch(cam.cameraInfo.torchState.value!=TorchState.ON)}
        analysis.setAnalyzer(worker){image->
          try{
            val plane=image.planes[0]
            val buffer=plane.buffer
            fun light(x:Int,y:Int)=buffer.get(y*plane.rowStride+x*plane.pixelStride).toInt() and 255
            val w=image.width;val h=image.height
            var l=w;var t=h;var r=0;var b=0;var count=0;var edges=0
            val threshold=((light(4,4)+light(w-5,4)+light(4,h-5)+light(w-5,h-5))/4+35).coerceIn(110,220)
            for(y in 3 until h-3 step 6)for(x in 3 until w-3 step 6){
              val v=light(x,y)
              if(v>threshold){l=min(l,x);t=min(t,y);r=max(r,x);b=max(b,y);count++}
              if(abs(v-light(x+2,y))>35)edges++
            }
            val page=if(count*36>w*h/5&&l>8&&t>8&&r<w-9&&b<h-9)Rect(l,t,r,b) else null
            runOnUiThread{
              val old=last
              stable=if(page!=null&&old!=null&&abs(page.left-old.left)+abs(page.right-old.right)+abs(page.top-old.top)+abs(page.bottom-old.bottom)<28&&edges>12)stable+1 else 0
              last=page
              hint.text=when{busy->"Saving…";page==null->"Place paper on a darker surface";edges<=12->"Check focus and lighting";else->"Page detected · Hold steady"}
              if(auto&&stable>=18&&!busy)capture()
            }
          }finally{image.close()}
        }
      }catch(_:Exception){Toast.makeText(this,"Camera unavailable. Try gallery import.",Toast.LENGTH_LONG).show();finish()}
    },executor)
  }
  override fun onDestroy(){worker.shutdown();super.onDestroy()}
}
