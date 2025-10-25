import express from 'express';
import puppeteer from 'puppeteer-core';

const app = express();
app.use(express.json());

// GANTI DENGAN TOKEN ANDA
const BROWSERLESS_TOKEN = 'token_anda_di_sini';

app.post('/capture-video', async (req, res) => {
  const { url } = req.body;
  
  if (!url) {
    return res.status(400).json({ error: 'URL required' });
  }

  let browser;
  try {
    console.log('Connecting to Browserless...');
    
    // STEP 4: Connect ke Browserless
    browser = await puppeteer.connect({
      browserWSEndpoint: `wss://chrome.browserless.io?token=${BROWSERLESS_TOKEN}`,
      headless: true
    });

    console.log('Connected to Browserless!');
    
    const page = await browser.newPage();
    
    // Array untuk menyimpan URLs
    const capturedUrls = {
      m3u8: [],
      mp4: [],
      ts: [],
      all: []
    };

    // Intercept network requests
    await page.setRequestInterception(true);
    
    page.on('request', (request) => {
      const requestUrl = request.url();
      capturedUrls.all.push(requestUrl);
      
      if (requestUrl.includes('.m3u8')) {
        capturedUrls.m3u8.push(requestUrl);
        console.log('M3U8 found:', requestUrl);
      }
      
      if (requestUrl.includes('.ts')) {
        capturedUrls.ts.push(requestUrl);
      }
      
      if (requestUrl.includes('.mp4')) {
        capturedUrls.mp4.push(requestUrl);
        console.log('MP4 found:', requestUrl);
      }
      
      request.continue();
    });

    console.log('Navigating to:', url);
    await page.goto(url, {
      waitUntil: 'networkidle2',
      timeout: 30000
    });

    // Tunggu video load
    await page.waitForTimeout(5000);

    // Coba extract dari jwplayer
    const jwplayerData = await page.evaluate(() => {
      if (typeof jwplayer === 'function') {
        try {
          const player = jwplayer();
          const playlist = player.getPlaylist();
          if (playlist && playlist[0] && playlist[0].sources) {
            return playlist[0].sources.map(s => s.file);
          }
        } catch(e) {
          return null;
        }
      }
      return null;
    });

    if (jwplayerData) {
      jwplayerData.forEach(file => {
        if (file && file.includes('.m3u8')) {
          capturedUrls.m3u8.push(file);
        }
        if (file && file.includes('.mp4')) {
          capturedUrls.mp4.push(file);
        }
      });
    }

    await browser.close();

    // Remove duplicates
    capturedUrls.m3u8 = [...new Set(capturedUrls.m3u8)];
    capturedUrls.mp4 = [...new Set(capturedUrls.mp4)];

    res.json({
      success: true,
      videoStreamUrl: capturedUrls.m3u8[0] || capturedUrls.mp4[0] || null,
      allM3U8: capturedUrls.m3u8,
      allMP4: capturedUrls.mp4,
      tsSegmentsCount: capturedUrls.ts.length,
      totalRequests: capturedUrls.all.length,
      message: capturedUrls.m3u8.length > 0 ? 'M3U8 URL captured successfully' : 'No M3U8 found'
    });

  } catch (error) {
    if (browser) await browser.close();
    
    console.error('Error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Health check
app.get('/', (req, res) => {
  res.json({ 
    message: 'Video Capture API is running!',
    usage: 'POST /capture-video with { "url": "https://example.com" }'
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Video capture API running on port ${PORT}`);
  console.log(`📍 Local: http://localhost:${PORT}`);
  console.log(`📝 Usage: POST http://localhost:${PORT}/capture-video`);
  console.log(`📝 Body: { "url": "https://putarvid.com/..." }`);
});
