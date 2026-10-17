package com.smartattendance.app.data.remote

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
 * Retrofit HTTP Client configured for Direct ESP32 Access Point operation.
 * Default URL: http://192.168.4.1/api/
 * Standalone offline architecture: Zero external router / zero cloud / zero SAP / zero Firebase.
 */
object RetrofitClient {
    const val DEFAULT_ESP32_URL = "http://192.168.4.1"
    private var baseUrl: String = "$DEFAULT_ESP32_URL/api/"
    private var currentToken: String? = null

    fun getBaseUrl(): String = baseUrl

    fun getBaseUrlWithoutApi(): String {
        return baseUrl.removeSuffix("api/").removeSuffix("/")
    }

    /**
     * Configures the ESP32 base URL.
     * Accepts: "http://192.168.4.1", "192.168.4.1", "http://192.168.4.1:80", etc.
     */
    fun setBaseUrl(url: String) {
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

    fun resetToDefault() {
        setBaseUrl(DEFAULT_ESP32_URL)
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
            .header("X-Classroom-Network", "ESP32_DIRECT_AP")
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
