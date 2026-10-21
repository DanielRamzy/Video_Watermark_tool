document.addEventListener('DOMContentLoaded', function () {
    // ---------------------------------------------------------------------
    // DOM elements
    // ---------------------------------------------------------------------
    const container = document.querySelector('.container');
    const videoUpload = document.getElementById('video-upload');
    const watermarkText = document.getElementById('watermark-text');
    const fontSize = document.getElementById('font-size');
    const fontSizeValue = document.getElementById('font-size-value');
    const textColor = document.getElementById('text-color');
    const opacity = document.getElementById('opacity');
    const opacityValue = document.getElementById('opacity-value');
    const position = document.getElementById('position');
    const videoCanvas = document.getElementById('video-canvas');
    const videoPreview = document.getElementById('video-preview');
    const processBtn = document.getElementById('process-btn');
    const downloadBtn = document.getElementById('download-btn');
    const videoTimeline = document.getElementById('video-timeline');
    const timeDisplay = document.getElementById('time-display');
    const watermarkDragContainer = document.getElementById('watermark-drag-container');
    const draggableWatermark = document.getElementById('draggable-watermark');
    const timelineContainer = document.getElementById('timeline-container');
    const overlay = document.getElementById('watermark-overlay-container');
    const progressContainer = document.getElementById('progress-container');
    const progressBar = document.getElementById('progress-bar');
    const progressText = document.getElementById('progress-text');
    const statusMessage = document.getElementById('status-message');

    const EDGE_MARGIN = 20; // distance from the edge for preset positions
    const DRAG_PADDING = 5; // keeps the dragged watermark off the very edge

    // ---------------------------------------------------------------------
    // State
    // ---------------------------------------------------------------------
    let sourceUrl = null;        // object URL of the uploaded video
    let sourceName = 'video';    // uploaded file name (without extension)
    let processedBlob = null;    // finished, watermarked video
    let isProcessing = false;
    let currentJob = null;       // the processing run in progress

    // Drag mode: the watermark position is stored as a fraction of the
    // preview size, so it maps cleanly onto the full-resolution video.
    let activeWatermark = null;
    let wmRelX = null;
    let wmRelY = null;
    let dragOffsetX = 0;
    let dragOffsetY = 0;
    let isDragging = false;

    // ---------------------------------------------------------------------
    // Watermark settings (live preview)
    // ---------------------------------------------------------------------
    function applyWatermarkStyle(el) {
        el.style.fontSize = fontSize.value + 'px';
        el.style.color = textColor.value;
        el.style.opacity = parseInt(opacity.value, 10) / 100;
        el.textContent = watermarkText.value || 'WATERMARK';
    }

    function refreshWatermarkStyles() {
        applyWatermarkStyle(draggableWatermark);
        if (activeWatermark) {
            applyWatermarkStyle(activeWatermark);
            positionWatermark(); // keep it inside the video if it grew
        }
    }

    fontSize.addEventListener('input', function () {
        fontSizeValue.textContent = this.value + 'px';
        refreshWatermarkStyles();
    });

    opacity.addEventListener('input', function () {
        opacityValue.textContent = this.value + '%';
        refreshWatermarkStyles();
    });

    watermarkText.addEventListener('input', refreshWatermarkStyles);
    textColor.addEventListener('input', refreshWatermarkStyles);
    position.addEventListener('change', updateModeUI);

    function hasVideo() {
        return Boolean(sourceUrl && videoPreview.videoWidth);
    }

    function updateModeUI() {
        const dragMode = position.value === 'drag';
        watermarkDragContainer.style.display = dragMode ? 'block' : 'none';
        timelineContainer.style.display = dragMode && hasVideo() ? 'block' : 'none';

        if (dragMode && hasVideo()) {
            placeDraggableWatermark();
        } else {
            removeDraggableWatermark();
        }
    }

    // ---------------------------------------------------------------------
    // Upload + preview
    // ---------------------------------------------------------------------
    videoUpload.addEventListener('change', function () {
        const file = this.files && this.files[0];
        if (!file) return;

        if (sourceUrl) URL.revokeObjectURL(sourceUrl);
        sourceUrl = URL.createObjectURL(file);
        sourceName = file.name.replace(/\.[^.]+$/, '') || 'video';

        processedBlob = null;
        downloadBtn.disabled = true;
        wmRelX = null;
        wmRelY = null;
        removeDraggableWatermark();
        setStatus('');

        videoCanvas.style.display = 'none';
        videoPreview.src = sourceUrl;
        videoPreview.style.display = 'block';
        videoPreview.load();
    });

    // These listeners are attached once (previously they were re-added on
    // every upload, which stacked duplicate handlers).
    videoPreview.addEventListener('loadedmetadata', function () {
        videoTimeline.max = Math.floor(videoPreview.duration) || 0;
        videoTimeline.value = 0;
        updateTimeDisplay(0, videoPreview.duration);
        updateModeUI();
    });

    videoPreview.addEventListener('timeupdate', function () {
        videoTimeline.value = videoPreview.currentTime;
        updateTimeDisplay(videoPreview.currentTime, videoPreview.duration);
    });

    videoTimeline.addEventListener('input', function () {
        videoPreview.currentTime = this.value;
    });

    function formatTime(seconds) {
        if (!isFinite(seconds) || seconds < 0) seconds = 0;
        const m = Math.floor(seconds / 60);
        const s = Math.floor(seconds % 60);
        return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    }

    function updateTimeDisplay(current, total) {
        timeDisplay.textContent = formatTime(current) + ' / ' + formatTime(total);
    }

    // ---------------------------------------------------------------------
    // Drag to position (mouse + touch via pointer events)
    // ---------------------------------------------------------------------
    function placeDraggableWatermark() {
        removeDraggableWatermark();

        const el = draggableWatermark.cloneNode(true);
        el.id = 'draggable-watermark-clone';
        applyWatermarkStyle(el);
        overlay.appendChild(el);
        activeWatermark = el;

        el.addEventListener('pointerdown', startDrag);
        el.addEventListener('pointermove', drag);
        el.addEventListener('pointerup', endDrag);
        el.addEventListener('pointercancel', endDrag);

        // Wait one frame so the video has its final on-screen size.
        requestAnimationFrame(function () {
            if (activeWatermark !== el) return;
            if (wmRelX === null) {
                const box = videoPreview.getBoundingClientRect();
                const wm = el.getBoundingClientRect();
                if (!box.width || !box.height) return;
                wmRelX = (box.width - wm.width - EDGE_MARGIN) / box.width;
                wmRelY = (box.height - wm.height - EDGE_MARGIN) / box.height;
            }
            positionWatermark();
        });
    }

    function removeDraggableWatermark() {
        isDragging = false;
        if (activeWatermark) activeWatermark.remove();
        activeWatermark = null;
    }

    function clamp(value, min, max) {
        return Math.max(min, Math.min(value, max));
    }

    // Moves the overlay watermark to (wmRelX, wmRelY), kept inside the video.
    function positionWatermark() {
        if (!activeWatermark || wmRelX === null) return;
        const box = videoPreview.getBoundingClientRect();
        if (!box.width || !box.height) return;
        const wm = activeWatermark.getBoundingClientRect();

        const x = clamp(wmRelX * box.width, DRAG_PADDING, box.width - wm.width - DRAG_PADDING);
        const y = clamp(wmRelY * box.height, DRAG_PADDING, box.height - wm.height - DRAG_PADDING);
        wmRelX = x / box.width;
        wmRelY = y / box.height;

        // The overlay spans the whole preview area, but the video can be
        // narrower and centered, so offset by the gap between the two.
        const area = overlay.getBoundingClientRect();
        activeWatermark.style.left = (box.left - area.left + x) + 'px';
        activeWatermark.style.top = (box.top - area.top + y) + 'px';
    }

    function startDrag(e) {
        if (isProcessing) return;
        isDragging = true;
        const rect = activeWatermark.getBoundingClientRect();
        dragOffsetX = e.clientX - rect.left;
        dragOffsetY = e.clientY - rect.top;
        activeWatermark.style.cursor = 'grabbing';
        activeWatermark.setPointerCapture(e.pointerId);
        e.preventDefault();
    }

    function drag(e) {
        if (!isDragging || !activeWatermark) return;
        const box = videoPreview.getBoundingClientRect();
        if (!box.width || !box.height) return;
        wmRelX = (e.clientX - box.left - dragOffsetX) / box.width;
        wmRelY = (e.clientY - box.top - dragOffsetY) / box.height;
        positionWatermark();
    }

    function endDrag() {
        isDragging = false;
        if (activeWatermark) activeWatermark.style.cursor = 'move';
    }

    window.addEventListener('resize', positionWatermark);

    // ---------------------------------------------------------------------
    // Processing
    // ---------------------------------------------------------------------
    processBtn.addEventListener('click', function () {
        if (isProcessing) {
            cancelProcessing();
            return;
        }
        if (!hasVideo()) {
            setStatus('Upload a video first.', 'error');
            return;
        }
        if (!watermarkText.value.trim()) {
            setStatus('Enter your watermark text first.', 'error');
            return;
        }
        startProcessing();
    });

    function pickMimeType(withAudio) {
        const candidates = withAudio
            ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm',
               'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4']
            : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm',
               'video/mp4;codecs=avc1.42E01E', 'video/mp4'];
        return candidates.find(function (type) {
            return MediaRecorder.isTypeSupported(type);
        }) || '';
    }

    // Snapshot of the watermark settings, taken when processing starts.
    function getWatermarkSettings(canvasWidth, canvasHeight) {
        const settings = {
            text: watermarkText.value.trim() || 'WATERMARK',
            size: parseInt(fontSize.value, 10),
            color: hexToRgbA(textColor.value, parseInt(opacity.value, 10) / 100),
            position: position.value,
            scale: 1,
            x: 0,
            y: 0
        };

        if (settings.position === 'drag') {
            const box = videoPreview.getBoundingClientRect();
            if (activeWatermark && wmRelX !== null && box.width > 0) {
                // What you see on the preview is what you get in the export:
                // scale position and size from preview pixels to video pixels.
                settings.scale = canvasWidth / box.width;
                const cs = getComputedStyle(activeWatermark);
                const insetX = activeWatermark.clientLeft + parseFloat(cs.paddingLeft);
                const insetY = activeWatermark.clientTop + parseFloat(cs.paddingTop);
                settings.x = wmRelX * canvasWidth + insetX * settings.scale;
                settings.y = wmRelY * canvasHeight + insetY * settings.scale;
            } else {
                settings.position = 'bottom-right';
            }
        }
        return settings;
    }

    function startProcessing() {
        if (typeof MediaRecorder === 'undefined' || !videoCanvas.captureStream) {
            setStatus("Your browser can't record video. Try the latest Chrome or Edge.", 'error');
            return;
        }

        const width = videoPreview.videoWidth;
        const height = videoPreview.videoHeight;
        const settings = getWatermarkSettings(width, height); // before the preview is hidden

        videoPreview.pause(); // stop the preview so it can't play over the export

        const ctx = videoCanvas.getContext('2d');
        videoCanvas.width = width;
        videoCanvas.height = height;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        // One hidden video element is the single source for both picture and sound.
        const video = document.createElement('video');
        video.src = sourceUrl;
        video.playsInline = true;
        video.preload = 'auto';

        // Route that element's audio into the recording ONLY. It is not
        // connected to the speakers, so processing is silent and the sound
        // stays perfectly in sync with the picture.
        let audioCtx = null;
        let audioTracks = [];
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            audioCtx = new AudioCtx();
            const source = audioCtx.createMediaElementSource(video);
            const destination = audioCtx.createMediaStreamDestination();
            source.connect(destination);
            audioTracks = destination.stream.getAudioTracks();
            audioCtx.resume();
        } catch (err) {
            console.warn('Audio capture unavailable, exporting video only:', err);
            video.muted = true;
            audioTracks = [];
            if (audioCtx) audioCtx.close();
            audioCtx = null;
        }

        const canvasStream = videoCanvas.captureStream();
        const stream = new MediaStream(canvasStream.getVideoTracks().concat(audioTracks));
        const mimeType = pickMimeType(audioTracks.length > 0);
        const options = {
            videoBitsPerSecond: clamp(width * height * 4, 4000000, 12000000),
            audioBitsPerSecond: 128000
        };
        if (mimeType) options.mimeType = mimeType;

        let recorder;
        try {
            recorder = new MediaRecorder(stream, options);
        } catch (err) {
            console.error(err);
            stream.getTracks().forEach(function (t) { t.stop(); });
            if (audioCtx) audioCtx.close();
            setStatus("Your browser couldn't start recording this video.", 'error');
            return;
        }

        const chunks = [];
        const job = {
            video: video,
            recorder: recorder,
            stream: stream,
            audioCtx: audioCtx,
            frameHandle: null,
            lastTime: -1,
            finished: false,
            cancelled: false,
            error: null,
            done: false
        };
        currentJob = job;

        function draw() {
            ctx.drawImage(video, 0, 0, width, height);
            drawWatermark(ctx, width, height, settings);
            if (isFinite(video.duration) && video.duration > 0) {
                setProgress(video.currentTime / video.duration);
            }
        }

        function loop() {
            if (job.finished) return;
            if (video.currentTime !== job.lastTime) { // only draw new frames
                job.lastTime = video.currentTime;
                draw();
            }
            job.frameHandle = requestAnimationFrame(loop);
        }

        recorder.addEventListener('dataavailable', function (e) {
            if (e.data && e.data.size > 0) chunks.push(e.data);
        });

        recorder.addEventListener('stop', function () {
            if (!job.cancelled && !job.error) {
                processedBlob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'video/webm' });
            }
            finalizeJob(job);
        });

        video.addEventListener('ended', function () {
            draw(); // make sure the very last frame is in the export
            finishJob(job);
        });

        video.addEventListener('error', function () {
            job.error = "This video couldn't be read. Try a different file or format.";
            finishJob(job);
        });

        video.addEventListener('loadeddata', function () {
            draw();
            recorder.start(1000);
            video.play().then(function () {
                if (!job.finished) job.frameHandle = requestAnimationFrame(loop);
            }).catch(function (err) {
                console.error(err);
                job.error = 'The browser blocked playback. Click Add Watermark again.';
                finishJob(job);
            });
        }, { once: true });

        processedBlob = null;
        setBusy(true);
        setProgress(0);
        setStatus('Processing in real time. Keep this tab open and visible until it finishes.');
    }

    // Stops playback and recording. The recorder's 'stop' event then finalizes.
    function finishJob(job) {
        if (job.finished) return;
        job.finished = true;
        cancelAnimationFrame(job.frameHandle);
        job.video.pause();

        if (job.recorder.state !== 'inactive') {
            // Give the last frame a moment to reach the recorder.
            setTimeout(function () { job.recorder.stop(); }, 100);
        } else {
            finalizeJob(job);
        }
    }

    function cancelProcessing() {
        if (!currentJob) return;
        currentJob.cancelled = true;
        finishJob(currentJob);
    }

    function finalizeJob(job) {
        if (job.done) return;
        job.done = true;

        job.stream.getTracks().forEach(function (t) { t.stop(); });
        if (job.audioCtx) job.audioCtx.close();
        job.video.removeAttribute('src');
        job.video.load();
        if (currentJob === job) currentJob = null;

        setBusy(false);

        if (job.error) {
            setStatus(job.error, 'error');
        } else if (job.cancelled) {
            setStatus('Processing cancelled.');
        } else if (processedBlob && processedBlob.size > 0) {
            downloadBtn.disabled = false;
            setStatus('Done! Your watermarked video is ready to download.', 'success');
        } else {
            setStatus('Something went wrong and the export came out empty. Please try again.', 'error');
        }
    }

    // ---------------------------------------------------------------------
    // UI state
    // ---------------------------------------------------------------------
    function setBusy(busy) {
        isProcessing = busy;
        container.classList.toggle('processing', busy);

        processBtn.textContent = busy ? 'Cancel' : 'Add Watermark';
        processBtn.classList.toggle('is-cancel', busy);
        if (busy) downloadBtn.disabled = true;

        [videoUpload, watermarkText, fontSize, textColor, opacity, position, videoTimeline]
            .forEach(function (el) { el.disabled = busy; });

        progressContainer.hidden = !busy;

        // While processing, show the live watermarked frames instead of the preview.
        videoPreview.style.display = busy || !sourceUrl ? 'none' : 'block';
        videoCanvas.style.display = busy ? 'block' : 'none';
        overlay.style.display = busy ? 'none' : '';
        if (!busy) requestAnimationFrame(positionWatermark);
    }

    function setProgress(fraction) {
        const pct = Math.round(clamp(fraction, 0, 1) * 100);
        progressBar.style.width = pct + '%';
        progressText.textContent = pct + '%';
    }

    function setStatus(message, type) {
        statusMessage.textContent = message;
        statusMessage.classList.toggle('is-error', type === 'error');
        statusMessage.classList.toggle('is-success', type === 'success');
    }

    // ---------------------------------------------------------------------
    // Download
    // ---------------------------------------------------------------------
    downloadBtn.addEventListener('click', function () {
        if (!processedBlob) return;

        let extension = '.webm';
        if (processedBlob.type.includes('mp4')) extension = '.mp4';

        const url = URL.createObjectURL(processedBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = sourceName + '-watermarked' + extension;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
            a.remove();
            URL.revokeObjectURL(url);
        }, 100);
    });

    // ---------------------------------------------------------------------
    // Drawing
    // ---------------------------------------------------------------------
    function drawWatermark(ctx, width, height, s) {
        const size = s.size * s.scale;

        ctx.save();
        ctx.font = 'bold ' + size + 'px Arial';
        ctx.fillStyle = s.color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';

        const textWidth = ctx.measureText(s.text).width;
        const textHeight = size;
        let x;
        let y;

        switch (s.position) {
            case 'drag':
                x = s.x;
                y = s.y;
                break;
            case 'top-left':
                x = EDGE_MARGIN;
                y = EDGE_MARGIN;
                break;
            case 'top-right':
                x = width - textWidth - EDGE_MARGIN;
                y = EDGE_MARGIN;
                break;
            case 'bottom-left':
                x = EDGE_MARGIN;
                y = height - textHeight - EDGE_MARGIN;
                break;
            case 'center':
                x = (width - textWidth) / 2;
                y = (height - textHeight) / 2;
                break;
            case 'bottom-right':
            default:
                x = width - textWidth - EDGE_MARGIN;
                y = height - textHeight - EDGE_MARGIN;
                break;
        }

        // Soft shadow for readability on any background
        ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
        ctx.shadowBlur = 5 * s.scale;
        ctx.shadowOffsetX = 2 * s.scale;
        ctx.shadowOffsetY = 2 * s.scale;

        ctx.fillText(s.text, x, y);
        ctx.restore();
    }

    // Convert hex color to rgba with alpha
    function hexToRgbA(hex, alpha) {
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
    }

    refreshWatermarkStyles();
    updateModeUI(); // show the drag panel right away, since drag is the default
});
