package com.smartattendance.app.data.remote

import android.content.Context
import com.google.gson.GsonBuilder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.util.concurrent.TimeUnit

/**
 * Retrofit HTTP Client configured exclusively for direct ESP32 LAN IP communication.
 * Connects to the ESP32 using its actual assigned local network IP address (e.g. http://192.168.31.36).
 * IP address is centrally configurable and persists across app restarts via SharedPreferences.
 * Standalone offline architecture: Works reliably without internet access or external domain resolution.
 */
object RetrofitClient {
    private const val PREFS_NAME = "smart_attendance_network_prefs"
    private const val KEY_ESP32_IP = "configured_esp32_lan_ip"

    // Default LAN IP for classroom router ESP32-S3 station mode
    const val DEFAULT_ESP32_URL = "http://192.168.31.36"

    private var appContext: Context? = null
    private var baseUrl: String = "$DEFAULT_ESP32_URL/api/"
    private var currentToken: String? = null

    /**
     * Initializes RetrofitClient with application context to restore saved ESP32 LAN IP.
     */
    fun init(context: Context) {
        appContext = context.applicationContext
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val savedIp = prefs.getString(KEY_ESP32_IP, null)
        if (!savedIp.isNullOrBlank()) {
            applyBaseUrl(savedIp)
        } else {
            applyBaseUrl(DEFAULT_ESP32_URL)
        }
    }

    fun getBaseUrl(): String = baseUrl

    fun getBaseUrlWithoutApi(): String {
        return baseUrl.removeSuffix("api/").removeSuffix("/")
    }

    /**
     * Configures the ESP32 LAN IP address for all Android API requests.
     * Accepts: "http://192.168.31.36", "192.168.31.36", "192.168.1.50:80", etc.
     */
    fun setBaseUrl(url: String, context: Context? = null) {
        applyBaseUrl(url)
        val ctx = context ?: appContext
        ctx?.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            ?.edit()
            ?.putString(KEY_ESP32_IP, getBaseUrlWithoutApi())
            ?.apply()
    }

    private fun applyBaseUrl(url: String) {
        val trimmed = url.trim()
        val normalized = if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            trimmed
        } else {
            "http://$trimmed"
        }
        val sanitized = if (normalized.endsWith("/")) normalized else "$normalized/"
        val fullUrl = if (sanitized.endsWith("api/")) sanitized else "${sanitized}api/"
        baseUrl = fullUrl
        retrofitInstance = null
    }

    fun resetToDefault(context: Context? = null) {
        setBaseUrl(DEFAULT_ESP32_URL, context)
    }

    fun setAuthToken(token: String?) {
        currentToken = token
    }

    private val authInterceptor = Interceptor { chain ->
        val original = chain.request()
        val now = Date()
        val localDate = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(now)
        val localTime = SimpleDateFormat("HH:mm:ss", Locale.US).format(now)

        val builder = original.newBuilder()
            .header("X-Classroom-Network", "LOCAL_LAN")
            .header("X-Device-Date", localDate)
            .header("X-Device-Time", localTime)
            .header("Accept", "application/json")

        currentToken?.let {
            builder.header("Authorization", "Bearer $it")
        }

        chain.proceed(builder.build())
    }

    private val okHttpClient: OkHttpClient by lazy {
        val logging = HttpLoggingInterceptor().apply {
            level = HttpLoggingInterceptor.Level.BODY
        }

        OkHttpClient.Builder()
            .addInterceptor(authInterceptor)
            .addInterceptor(logging)
            .connectTimeout(5, TimeUnit.SECONDS)
            .readTimeout(8, TimeUnit.SECONDS)
            .writeTimeout(8, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
            .build()
    }

    private val gson by lazy {
        GsonBuilder().disableHtmlEscaping().create()
    }

    private var retrofitInstance: Retrofit? = null

    val apiService: ApiService
        get() {
            if (retrofitInstance == null) {
                retrofitInstance = Retrofit.Builder()
                    .baseUrl(baseUrl)
                    .client(okHttpClient)
                    .addConverterFactory(GsonConverterFactory.create(gson))
                    .build()
            }
            return retrofitInstance!!.create(ApiService::class.java)
        }
}
