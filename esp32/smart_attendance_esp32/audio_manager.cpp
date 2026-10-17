// ==============================================================================
// SMART ATTENDANCE - AUDIO NOTIFICATION MANAGER IMPLEMENTATION
// FreeRTOS Task + driver/i2s_std.h (ESP-IDF 5.x / Arduino Core 3.x)
// High-efficiency, non-blocking audio engine for MAX98357A I2S amplifier
// ==============================================================================

#include "audio_manager.h"
#include "audio_assets.h"
#include "driver/i2s_std.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/queue.h"
#include <math.h>
#include <string.h>

static i2s_chan_handle_t tx_chan = NULL;
static bool s_audioInitialized = false;
static volatile bool s_audioPlaying = false;

// Software volume setting (0.85 delivers high acoustic volume into 16 ohm 0.5W speaker
// without digital saturation or exceeding thermal limits)
static float s_audioVolume = 0.85f;

// Event structure for FreeRTOS queue
struct AudioQueueItem {
  AudioEvent event;
  char dedupeKey[48];
};

#define AUDIO_QUEUE_SIZE 12
#define DMA_BUFFER_SAMPLES 256

static QueueHandle_t s_audioQueue = NULL;
static TaskHandle_t s_audioTaskHandle = NULL;

// Ring buffer cache of recently played deduplication keys
#define DEDUPE_CACHE_SIZE 32
static char s_dedupeCache[DEDUPE_CACHE_SIZE][48];
static int s_dedupeCacheHead = 0;

static bool isEventDuplicate(const char* key) {
  if (!key || strlen(key) == 0) {
    return false;
  }
  for (int i = 0; i < DEDUPE_CACHE_SIZE; i++) {
    if (strcmp(s_dedupeCache[i], key) == 0) {
      return true;
    }
  }
  return false;
}

static void recordEventKey(const char* key) {
  if (!key || strlen(key) == 0) {
    return;
  }
  strncpy(s_dedupeCache[s_dedupeCacheHead], key, sizeof(s_dedupeCache[0]) - 1);
  s_dedupeCache[s_dedupeCacheHead][sizeof(s_dedupeCache[0]) - 1] = '\0';
  s_dedupeCacheHead = (s_dedupeCacheHead + 1) % DEDUPE_CACHE_SIZE;
}

// Pre-declare worker and synthesis helpers
static void audioWorkerTask(void* param);
static void playToneDirect(float frequencyHz, uint32_t durationMs, float gain = 1.0f);
static void playSilence(uint32_t durationMs);
static void playPcmArray(const int16_t* samples, uint32_t sampleCount, uint32_t sampleRate, float gain = 1.0f);

bool initAudioManager() {
  if (s_audioInitialized) {
    return true;
  }

  Serial.println("[AUDIO] Initializing MAX98357A I2S driver on pins:");
  Serial.printf("[AUDIO]   BCLK (Bit Clock) : GPIO %d\n", I2S_BCLK_PIN);
  Serial.printf("[AUDIO]   LRC  (Word Select): GPIO %d\n", I2S_LRC_PIN);
  Serial.printf("[AUDIO]   DIN  (Data Out)   : GPIO %d\n", I2S_DIN_PIN);

  // Initialize dedupe cache
  for (int i = 0; i < DEDUPE_CACHE_SIZE; i++) {
    s_dedupeCache[i][0] = '\0';
  }

  // 1. Create I2S TX channel
  i2s_chan_config_t chan_cfg = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_0, I2S_ROLE_MASTER);
  chan_cfg.dma_desc_num = 6;
  chan_cfg.dma_frame_num = DMA_BUFFER_SAMPLES;
  chan_cfg.auto_clear = true;

  esp_err_t ret = i2s_new_channel(&chan_cfg, &tx_chan, NULL);
  if (ret != ESP_OK) {
    Serial.printf("[AUDIO] ERROR: i2s_new_channel failed: 0x%X\n", ret);
    return false;
  }

  // 2. Configure I2S standard clock and slot configs
  // Standard Philips I2S 16-bit stereo frame format with left slot active.
  // MAX98357A requires continuous BCLK, WS, and DIN transitions to lock PLL.
  i2s_std_config_t std_cfg;
  memset(&std_cfg, 0, sizeof(std_cfg));

  // Clock configuration: 16kHz sample rate, 256x MCLK multiple
  std_cfg.clk_cfg.sample_rate_hz = 16000;
  std_cfg.clk_cfg.clk_src = I2S_CLK_SRC_DEFAULT;
  std_cfg.clk_cfg.mclk_multiple = I2S_MCLK_MULTIPLE_256;
  std_cfg.clk_cfg.bclk_div = 8;

  // Slot configuration: 16-bit Philips standard mono format on left slot
  std_cfg.slot_cfg.data_bit_width = I2S_DATA_BIT_WIDTH_16BIT;
  std_cfg.slot_cfg.slot_bit_width = I2S_SLOT_BIT_WIDTH_AUTO;
  std_cfg.slot_cfg.slot_mode = I2S_SLOT_MODE_MONO;
  std_cfg.slot_cfg.slot_mask = I2S_STD_SLOT_LEFT;
  std_cfg.slot_cfg.ws_width = 16;
  std_cfg.slot_cfg.ws_pol = false;
  std_cfg.slot_cfg.bit_shift = true;

  // GPIO configuration
  std_cfg.gpio_cfg.mclk = I2S_GPIO_UNUSED;
  std_cfg.gpio_cfg.bclk = (gpio_num_t)I2S_BCLK_PIN;
  std_cfg.gpio_cfg.ws   = (gpio_num_t)I2S_LRC_PIN;
  std_cfg.gpio_cfg.dout = (gpio_num_t)I2S_DIN_PIN;
  std_cfg.gpio_cfg.din  = I2S_GPIO_UNUSED;
  std_cfg.gpio_cfg.invert_flags.mclk_inv = false;
  std_cfg.gpio_cfg.invert_flags.bclk_inv = false;
  std_cfg.gpio_cfg.invert_flags.ws_inv   = false;

  ret = i2s_channel_init_std_mode(tx_chan, &std_cfg);
  if (ret != ESP_OK) {
    Serial.printf("[AUDIO] ERROR: i2s_channel_init_std_mode failed: 0x%X\n", ret);
    i2s_del_channel(tx_chan);
    tx_chan = NULL;
    return false;
  }

  ret = i2s_channel_enable(tx_chan);
  if (ret != ESP_OK) {
    Serial.printf("[AUDIO] ERROR: i2s_channel_enable failed: 0x%X\n", ret);
    i2s_del_channel(tx_chan);
    tx_chan = NULL;
    return false;
  }

  // 3. Create FreeRTOS Queue and Task
  s_audioQueue = xQueueCreate(AUDIO_QUEUE_SIZE, sizeof(AudioQueueItem));
  if (s_audioQueue == NULL) {
    Serial.println("[AUDIO] ERROR: Failed to create audio event queue");
    i2s_channel_disable(tx_chan);
    i2s_del_channel(tx_chan);
    tx_chan = NULL;
    return false;
  }

  // Pin audio worker task to Core 1 with priority 2
  BaseType_t taskCreated = xTaskCreatePinnedToCore(
    audioWorkerTask,
    "audio_worker",
    4096,
    NULL,
    2,
    &s_audioTaskHandle,
    1
  );

  if (taskCreated != pdPASS) {
    Serial.println("[AUDIO] ERROR: Failed to create FreeRTOS audio worker task");
    vQueueDelete(s_audioQueue);
    s_audioQueue = NULL;
    i2s_channel_disable(tx_chan);
    i2s_del_channel(tx_chan);
    tx_chan = NULL;
    return false;
  }

  s_audioInitialized = true;
  Serial.printf("[AUDIO] MAX98357A I2S Audio Manager successfully initialized (16kHz Mono, Vol: %.2f).\n", s_audioVolume);
  return true;
}

bool playAudioEvent(AudioEvent event, const char* deduplicationKey, bool highPriority) {
  if (!s_audioInitialized || s_audioQueue == NULL || event == AUDIO_EVT_NONE) {
    return false;
  }

  // Check deduplication key before enqueuing
  if (deduplicationKey && strlen(deduplicationKey) > 0) {
    if (isEventDuplicate(deduplicationKey)) {
      Serial.printf("[AUDIO] Ignored duplicate event '%s'\n", deduplicationKey);
      return false;
    }
  }

  AudioQueueItem item;
  item.event = event;
  if (deduplicationKey) {
    strncpy(item.dedupeKey, deduplicationKey, sizeof(item.dedupeKey) - 1);
    item.dedupeKey[sizeof(item.dedupeKey) - 1] = '\0';
  } else {
    item.dedupeKey[0] = '\0';
  }

  BaseType_t res;
  if (highPriority) {
    res = xQueueSendToFront(s_audioQueue, &item, 0);
  } else {
    res = xQueueSend(s_audioQueue, &item, 0);
  }

  if (res == pdPASS) {
    if (deduplicationKey && strlen(deduplicationKey) > 0) {
      recordEventKey(deduplicationKey);
    }
    return true;
  }

  Serial.println("[AUDIO] Warning: Audio event queue full, dropped event");
  return false;
}

bool playAudioTest(int testType) {
  if (!s_audioInitialized) {
    Serial.println("[AUDIO-TEST] Error: Audio subsystem not initialized!");
    return false;
  }

  switch (testType) {
    case 1:
      Serial.println("[AUDIO-TEST] Testing Event A: Startup beep...");
      return playAudioEvent(AUDIO_EVT_BOOT_STARTUP, nullptr, true);
    case 2:
      Serial.println("[AUDIO-TEST] Testing Event B: 'Session activated' speech...");
      return playAudioEvent(AUDIO_EVT_SESSION_ACTIVATED, nullptr, true);
    case 3:
      Serial.println("[AUDIO-TEST] Testing Event C: 'Session going to end' speech...");
      return playAudioEvent(AUDIO_EVT_SESSION_GOING_TO_END, nullptr, true);
    case 4:
      Serial.println("[AUDIO-TEST] Testing Event D: 'Session ended' speech...");
      return playAudioEvent(AUDIO_EVT_SESSION_ENDED, nullptr, true);
    case 5:
      Serial.println("[AUDIO-TEST] Testing Event E: Attendance success beep...");
      return playAudioEvent(AUDIO_EVT_ATTENDANCE_SUCCESS, nullptr, true);
    default:
      Serial.println("[AUDIO-TEST] Unknown test type (must be 1 to 5).");
      return false;
  }
}

bool isAudioInitialized() {
  return s_audioInitialized;
}

bool isAudioPlaying() {
  return s_audioPlaying;
}

void setAudioVolume(float vol) {
  if (vol < 0.0f) vol = 0.0f;
  if (vol > 1.0f) vol = 1.0f;
  s_audioVolume = vol;
  Serial.printf("[AUDIO] Digital volume set to: %.2f\n", s_audioVolume);
}

float getAudioVolume() {
  return s_audioVolume;
}

// Generate smooth sine tone with raised-cosine fade-in and fade-out to prevent pops/clicks
static void playToneDirect(float frequencyHz, uint32_t durationMs, float gain) {
  if (!tx_chan) return;

  const uint32_t sampleRate = 16000;
  uint32_t totalSamples = (sampleRate * durationMs) / 1000;
  if (totalSamples == 0) return;

  int16_t buffer[DMA_BUFFER_SAMPLES];
  float phase = 0.0f;
  float phaseIncrement = (2.0f * M_PI * frequencyHz) / (float)sampleRate;
  float currentVol = s_audioVolume * gain;
  if (currentVol > 1.0f) currentVol = 1.0f;

  uint32_t rampSamples = 96; // 6ms raised envelope ramp
  if (rampSamples > totalSamples / 2) {
    rampSamples = totalSamples / 2;
  }

  uint32_t samplesRemaining = totalSamples;
  uint32_t sampleIndex = 0;

  while (samplesRemaining > 0) {
    uint32_t batch = (samplesRemaining > DMA_BUFFER_SAMPLES) ? DMA_BUFFER_SAMPLES : samplesRemaining;

    for (uint32_t i = 0; i < batch; i++) {
      float envelope = 1.0f;
      if (sampleIndex < rampSamples) {
        envelope = 0.5f * (1.0f - cosf((float)sampleIndex * M_PI / (float)rampSamples));
      } else if (sampleIndex > (totalSamples - rampSamples)) {
        envelope = 0.5f * (1.0f - cosf((float)(totalSamples - sampleIndex) * M_PI / (float)rampSamples));
      }

      float val = sinf(phase) * 32760.0f * currentVol * envelope;
      if (val > 32767.0f) val = 32767.0f;
      if (val < -32768.0f) val = -32768.0f;
      buffer[i] = (int16_t)val;

      phase += phaseIncrement;
      if (phase >= 2.0f * M_PI) {
        phase -= 2.0f * M_PI;
      }
      sampleIndex++;
    }

    size_t bytes_written = 0;
    i2s_channel_write(tx_chan, buffer, batch * sizeof(int16_t), &bytes_written, portMAX_DELAY);
    samplesRemaining -= batch;
  }
}

static void playSilence(uint32_t durationMs) {
  if (!tx_chan || durationMs == 0) return;
  const uint32_t sampleRate = 16000;
  uint32_t totalSamples = (sampleRate * durationMs) / 1000;
  int16_t buffer[DMA_BUFFER_SAMPLES];
  memset(buffer, 0, sizeof(buffer));

  uint32_t samplesRemaining = totalSamples;
  while (samplesRemaining > 0) {
    uint32_t batch = (samplesRemaining > DMA_BUFFER_SAMPLES) ? DMA_BUFFER_SAMPLES : samplesRemaining;
    size_t bytes_written = 0;
    i2s_channel_write(tx_chan, buffer, batch * sizeof(int16_t), &bytes_written, portMAX_DELAY);
    samplesRemaining -= batch;
  }
}

static void playPcmArray(const int16_t* samples, uint32_t sampleCount, uint32_t sampleRate, float gain) {
  if (!tx_chan || !samples || sampleCount == 0) return;

  int16_t buffer[DMA_BUFFER_SAMPLES];
  uint32_t samplesRemaining = sampleCount;
  uint32_t readOffset = 0;

  float vol = s_audioVolume * gain;
  if (vol > 1.0f) vol = 1.0f;

  while (samplesRemaining > 0) {
    uint32_t batch = (samplesRemaining > DMA_BUFFER_SAMPLES) ? DMA_BUFFER_SAMPLES : samplesRemaining;

    for (uint32_t i = 0; i < batch; i++) {
      int16_t rawPcm = (int16_t)pgm_read_word(&samples[readOffset + i]);
      float scaled = (float)rawPcm * vol;
      if (scaled > 32767.0f) scaled = 32767.0f;
      if (scaled < -32768.0f) scaled = -32768.0f;
      buffer[i] = (int16_t)scaled;
    }

    size_t bytes_written = 0;
    i2s_channel_write(tx_chan, buffer, batch * sizeof(int16_t), &bytes_written, portMAX_DELAY);

    readOffset += batch;
    samplesRemaining -= batch;
  }
}

static void audioWorkerTask(void* param) {
  AudioQueueItem item;

  while (true) {
    if (xQueueReceive(s_audioQueue, &item, portMAX_DELAY) == pdTRUE) {
      s_audioPlaying = true;

      switch (item.event) {
        case AUDIO_EVT_BOOT_STARTUP:
          // Event A: Startup beep - crisp ascending chime: C5 (523Hz, 90ms) -> E5 (659Hz, 140ms)
          playToneDirect(523.25f, 90, 1.0f);
          playSilence(30);
          playToneDirect(659.25f, 140, 1.0f);
          break;

        case AUDIO_EVT_SESSION_ACTIVATED:
          // Event B: Speech "Session activated."
          playPcmArray(AUDIO_SESSION_ACTIVATED_SAMPLES, AUDIO_SESSION_ACTIVATED_SAMPLE_COUNT, AUDIO_SESSION_ACTIVATED_SAMPLE_RATE, 1.0f);
          break;

        case AUDIO_EVT_SESSION_GOING_TO_END:
          // Event C: Speech "Session going to end." (20s warning)
          playPcmArray(AUDIO_SESSION_GOING_TO_END_SAMPLES, AUDIO_SESSION_GOING_TO_END_SAMPLE_COUNT, AUDIO_SESSION_GOING_TO_END_SAMPLE_RATE, 1.0f);
          break;

        case AUDIO_EVT_SESSION_ENDED:
          // Event D: Speech "Session ended."
          playPcmArray(AUDIO_SESSION_ENDED_SAMPLES, AUDIO_SESSION_ENDED_SAMPLE_COUNT, AUDIO_SESSION_ENDED_SAMPLE_RATE, 1.0f);
          break;

        case AUDIO_EVT_ATTENDANCE_SUCCESS:
          // Event E: Single crisp confirmation beep (1046Hz C6, 120ms)
          playToneDirect(1046.5f, 120, 1.0f);
          break;

        case AUDIO_EVT_SPEAKER_TEST:
          // Standard test beep (880Hz A5, 150ms)
          playToneDirect(880.0f, 150, 1.0f);
          break;

        default:
          break;
      }

      // Small 40ms inter-event spacing
      playSilence(40);
      s_audioPlaying = false;
    }
  }
}
