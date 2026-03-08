const videoElement = document.getElementById('input_video');
const canvasElement = document.getElementById('output_canvas');
const canvasCtx = canvasElement.getContext('2d');

const statusText = document.getElementById('gesture-status');
const colorSwatches = document.querySelectorAll('.color-swatch');
const brushSizeInput = document.getElementById('brush-size');
const clearBtn = document.getElementById('clear-btn');

// State variables
let currentColor = '#ef4444'; // default red
let currentBrushSize = 5;
let isDrawing = false;
let lastX = 0;
let lastY = 0;

// To support drawing persistently over the video frame, we need an off-screen canvas or simply array of strokes
// Storing strokes: each stroke is an array of points {x, y, color, size}
let strokes = [];
let currentStroke = [];

// Screen sizes
let width, height;

function resizeCanvas() {
    width = window.innerWidth;
    height = window.innerHeight;
    canvasElement.width = width;
    canvasElement.height = height;
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// UI Event Listeners
colorSwatches.forEach(swatch => {
    swatch.addEventListener('click', (e) => {
        colorSwatches.forEach(s => s.classList.remove('active'));
        e.target.classList.add('active');
        currentColor = e.target.getAttribute('data-color');
    });
});

brushSizeInput.addEventListener('input', (e) => {
    currentBrushSize = parseInt(e.target.value);
});

clearBtn.addEventListener('click', () => {
    strokes = [];
    currentStroke = [];
});

function drawStrokes(ctx) {
    // Draw all completed strokes
    strokes.forEach(stroke => {
        if (stroke.length < 2) return;
        ctx.beginPath();
        ctx.moveTo(stroke[0].x * width, stroke[0].y * height);
        for (let i = 1; i < stroke.length; i++) {
            ctx.lineTo(stroke[i].x * width, stroke[i].y * height);
        }
        ctx.strokeStyle = stroke[0].color;
        ctx.lineWidth = stroke[0].size;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.stroke();
    });

    // Draw the active stroke
    if (currentStroke.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(currentStroke[0].x * width, currentStroke[0].y * height);
        for (let i = 1; i < currentStroke.length; i++) {
            ctx.lineTo(currentStroke[i].x * width, currentStroke[i].y * height);
        }
        ctx.strokeStyle = currentStroke[0].color;
        ctx.lineWidth = currentStroke[0].size;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.stroke();
    }
}

// MediaPipe Hands Initialization
const hands = new Hands({locateFile: (file) => {
  return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
}});

hands.setOptions({
  maxNumHands: 1,
  modelComplexity: 1,
  minDetectionConfidence: 0.7,
  minTrackingConfidence: 0.7
});

hands.onResults(onResults);

const camera = new Camera(videoElement, {
  onFrame: async () => {
    await hands.send({image: videoElement});
  },
  width: 1280,
  height: 720
});
camera.start();

function onResults(results) {
    statusText.innerText = "Tracking Hand...";
    // Clear canvas and draw video frame
    canvasCtx.save();
    canvasCtx.clearRect(0, 0, width, height);
    
    // Draw webcam feed
    // Note: Since canvas is mirrored via CSS (`transform: scaleX(-1)`), we can just draw image directly.
    canvasCtx.drawImage(results.image, 0, 0, width, height);

    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        const landmarks = results.multiHandLandmarks[0];
        
        // Draw hand landmarks (optional, but good for feedback)
        drawConnectors(canvasCtx, landmarks, HAND_CONNECTIONS, {color: 'rgba(255, 255, 255, 0.4)', lineWidth: 2});
        drawLandmarks(canvasCtx, landmarks, {color: 'rgba(255, 255, 255, 0.8)', lineWidth: 1, radius: 2});

        // ---------------------------------------------
        // Gesture Logic
        // ---------------------------------------------
        const indexTip = landmarks[8];
        const indexPip = landmarks[6];
        const middleTip = landmarks[12];
        const middlePip = landmarks[10];
        const ringTip = landmarks[16];
        const ringPip = landmarks[14];
        const pinkyTip = landmarks[20];
        const pinkyPip = landmarks[18];

        // Basic finger raised checks
        // Y-axis goes down, so smaller y means finger is higher (extended)
        const isIndexUp = indexTip.y < indexPip.y && indexTip.y < landmarks[5].y;
        const isMiddleUp = middleTip.y < middlePip.y && middleTip.y < landmarks[9].y;
        const isRingUp = ringTip.y < ringPip.y && ringTip.y < landmarks[13].y;
        const isPinkyUp = pinkyTip.y < pinkyPip.y && pinkyTip.y < landmarks[17].y;

        // Condition 1: Draw (Index up, Middle down)
        if (isIndexUp && !isMiddleUp) {
            statusText.innerText = "Drawing...";
            const point = {
                x: indexTip.x, // Normalized coordinates [0.0, 1.0]
                y: indexTip.y,
                color: currentColor,
                size: currentBrushSize
            };
            currentStroke.push(point);

            // Draw a brush cursor indicator at the index tip
            canvasCtx.beginPath();
            canvasCtx.arc(indexTip.x * width, indexTip.y * height, currentBrushSize/2, 0, 2 * Math.PI);
            canvasCtx.fillStyle = currentColor;
            canvasCtx.fill();
            canvasCtx.strokeStyle = 'white';
            canvasCtx.lineWidth = 1;
            canvasCtx.stroke();
        } 
        // Condition 2: Hover / Move (Index up AND Middle up)
        else if (isIndexUp && isMiddleUp) {
            statusText.innerText = "Hovering...";
            if (currentStroke.length > 0) {
                strokes.push(currentStroke);
                currentStroke = [];
            }

            // Draw a hover cursor indicator
            canvasCtx.beginPath();
            canvasCtx.arc(indexTip.x * width, indexTip.y * height, currentBrushSize/2, 0, 2 * Math.PI);
            canvasCtx.fillStyle = 'rgba(255,255,255,0.5)';
            canvasCtx.fill();
            canvasCtx.strokeStyle = 'white';
            canvasCtx.lineWidth = 2;
            canvasCtx.stroke();
        }
        else {
            // Other gestures, stop drawing
            if (currentStroke.length > 0) {
                strokes.push(currentStroke);
                currentStroke = [];
            }
        }
    } else {
        if (currentStroke.length > 0) {
            strokes.push(currentStroke);
            currentStroke = [];
        }
        statusText.innerText = "Waiting for hand...";
    }

    // Render all saved strokes on top of everything
    drawStrokes(canvasCtx);
    
    canvasCtx.restore();
}
