/* ==========================================================================
   AARADHYA INVENTORY TOOL - CAMERA & BARCODE SCANNER
   ========================================================================== */

class ScannerManager {
  constructor() {
    this.html5QrcodeScanner = null;
    this.stream = null;
    this.activeMode = null; // 'ENTRY' or 'EXIT'
    this.onScanSuccessCallback = null;
  }

  // Open overlay & initialize camera or fallback
  async openScanner(mode, onScanSuccess) {
    this.activeMode = mode;
    this.onScanSuccessCallback = onScanSuccess;

    const overlay = document.getElementById('scanner-overlay');
    const titleEl = document.getElementById('scanner-mode-title');
    
    if (titleEl) {
      titleEl.innerText = mode === 'ENTRY' ? '📥 Stock Entry Scanner' : '📤 Stock Exit Scanner';
    }

    overlay.classList.add('active');

    // Attempt video camera stream initialization
    try {
      const videoEl = document.getElementById('camera-feed');
      if (videoEl && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        this.stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' }
        });
        videoEl.srcObject = this.stream;
        videoEl.play();
      }
    } catch (err) {
      console.warn('Camera stream permission or device unavailable, falling back to simulated snapshot mode:', err);
    }
  }

  closeScanner() {
    const overlay = document.getElementById('scanner-overlay');
    if (overlay) overlay.classList.remove('active');

    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
  }

  // Trigger manual barcode / article lookup
  triggerManualLookup(articleNo) {
    if (!articleNo || !articleNo.trim()) return;
    this.closeScanner();
    if (this.onScanSuccessCallback) {
      this.onScanSuccessCallback({
        type: 'MANUAL',
        articleNo: articleNo.trim()
      });
    }
  }

  // Capture video frame snapshot for new product photo or AI visual recognition
  captureSnapshot() {
    const videoEl = document.getElementById('camera-feed');
    const canvas = document.createElement('canvas');
    if (videoEl && videoEl.videoWidth > 0) {
      canvas.width = videoEl.videoWidth;
      canvas.height = videoEl.videoHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.85);
    }
    // Default placeholder emoji if camera snapshot is unavailable
    return '📷';
  }
}

window.scannerManager = new ScannerManager();
