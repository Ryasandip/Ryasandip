
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js';

/* =====================================================
   F1 RACING 3D - HUNGARORING 2020
   ENGINE SOUND FIX + GROUND ALIGNMENT
===================================================== */

const CONFIG = {
    carPath: './models/formula_1_car.glb',
    trackPath: './models/hungaroring_2020_layout.glb',
    audioPath: './AUDIO/f1-engine-sound-f1-2026.mp3',

    trackPosition: new THREE.Vector3(0, 0, 0),
    trackRotation: new THREE.Euler(0, 0, 0),

    startPosition: new THREE.Vector3(-235, 40, 350),
    startRotation: 0,

    // PHYSICS
    acceleration: 38,
    braking: 65,
    maxSpeed: 95,
    reverseSpeed: 18,
    steering: 1.8,
    drag: 0.65,

    // CAMERA
    cameraDistance: 17,
    cameraHeight: 7,
    cameraLookHeight: 1.2,
    cameraSmoothness: 5,

    // CAR
    carLength: 5,
    groundClearance: 0.06,

    // GROUND
    groundRayHeight: 100,
    groundRayDistance: 2000,
    groundUpdateInterval: 0.12,
    groundFollowSmoothness: 0.3,

    // RACE
    totalLaps: 3,
    startLineRadius: 18,

    // GRAPHICS
    maxPixelRatio: 1.5,
    shadowResolution: 2048,
    exposure: 1.15,

    // ENGINE AUDIO
    engineMinSpeed: 0.5,
    engineMinPitch: 0.85,
    engineMaxPitch: 1.7,
    engineMinVolume: 0.12,
    engineMaxVolume: 0.75,
    engineSmoothness: 5
};

/* =====================================================
   VARIABLES
===================================================== */

let scene;
let camera;
let renderer;
let clock;
let loader;

let carRoot = null;
let carModel = null;
let trackRoot = null;

let sunlight = null;

let trackLoaded = false;
let carLoaded = false;

let gameStarted = false;
let paused = false;
let raceFinished = false;

let speed = 0;
let gear = 1;
let rpm = 0;

let currentLap = 1;
let raceTime = 0;

let lapArmed = false;
let lastLapTrigger = 0;

let engineAudio = null;
let engineSoundStarted = false;
let enginePlayPending = false;

let groundUpdateTimer = 0;

const keys = {};

const startPoint = CONFIG.startPosition.clone();

const groundRaycaster = new THREE.Raycaster();
const groundDirection = new THREE.Vector3(0, -1, 0);
const groundNormalMatrix = new THREE.Matrix3();
const groundNormal = new THREE.Vector3();

const cameraDesired = new THREE.Vector3();
const cameraTarget = new THREE.Vector3();
const cameraBehind = new THREE.Vector3();
const forwardDirection = new THREE.Vector3();

const ui = {
    container: document.getElementById('game-container'),
    menu: document.getElementById('main-menu'),
    start: document.getElementById('start-button'),
    hud: document.getElementById('hud'),

    position: document.getElementById('position'),
    lap: document.getElementById('current-lap'),
    time: document.getElementById('race-time'),
    speed: document.getElementById('speed'),
    gear: document.getElementById('gear'),
    rpm: document.getElementById('rpm-bar'),

    pauseMenu: document.getElementById('pause-menu'),
    resume: document.getElementById('resume-button'),
    restart: document.getElementById('restart-button'),
    mainMenu: document.getElementById('main-menu-button'),

    error: document.getElementById('error-message')
};

/* =====================================================
   INITIALIZATION
===================================================== */

init();

function init() {

    if (!ui.container) {
        console.error('game-container tidak ditemukan!');
        return;
    }

    loader = new GLTFLoader();
    clock = new THREE.Clock();

    createScene();
    createRenderer();
    createLighting();
    createEngineSound();
    createEvents();

    loadTrack();
    loadCar();

    window.addEventListener('resize', onResize);

    window.addEventListener('blur', () => {
        Object.keys(keys).forEach(key => {
            keys[key] = false;
        });
    });

    animate();
}

/* =====================================================
   SCENE
===================================================== */

function createScene() {

    scene = new THREE.Scene();

    scene.background = new THREE.Color(0x9bbbd2);

    scene.fog = new THREE.FogExp2(
        0x9bbbd2,
        0.000055
    );

    camera = new THREE.PerspectiveCamera(
        65,
        1,
        0.1,
        10000
    );

    camera.position.set(0, 100, 200);
}

/* =====================================================
   RENDERER
===================================================== */

function createRenderer() {

    renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance'
    });

    renderer.setPixelRatio(
        Math.min(
            window.devicePixelRatio,
            CONFIG.maxPixelRatio
        )
    );

    renderer.setSize(
        ui.container.clientWidth || window.innerWidth,
        ui.container.clientHeight || window.innerHeight
    );

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = CONFIG.exposure;

    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.outline = 'none';

    ui.container.appendChild(renderer.domElement);
}

/* =====================================================
   LIGHTING
===================================================== */

function createLighting() {

    const hemisphere = new THREE.HemisphereLight(
        0xc7e5ff,
        0x39432c,
        2
    );

    scene.add(hemisphere);

    sunlight = new THREE.DirectionalLight(
        0xfff4df,
        4
    );

    sunlight.position.set(-500, 1000, 500);
    sunlight.castShadow = true;

    sunlight.shadow.mapSize.set(
        CONFIG.shadowResolution,
        CONFIG.shadowResolution
    );

    sunlight.shadow.camera.near = 1;
    sunlight.shadow.camera.far = 4000;

    sunlight.shadow.camera.left = -1200;
    sunlight.shadow.camera.right = 1200;
    sunlight.shadow.camera.top = 1200;
    sunlight.shadow.camera.bottom = -1200;

    sunlight.shadow.bias = -0.00015;
    sunlight.shadow.normalBias = 0.025;

    scene.add(sunlight);

    const skyLight = new THREE.DirectionalLight(
        0x9fcaff,
        1.5
    );

    skyLight.position.set(500, 500, -500);
    scene.add(skyLight);

    const groundLight = new THREE.DirectionalLight(
        0xffd7a0,
        0.7
    );

    groundLight.position.set(0, 100, 500);
    scene.add(groundLight);
}

/* =====================================================
   ENGINE SOUND - FIXED
===================================================== */

function createEngineSound() {

    engineAudio = new Audio(CONFIG.audioPath);

    engineAudio.loop = true;
    engineAudio.preload = 'auto';
    engineAudio.volume = 0;
    engineAudio.playbackRate = CONFIG.engineMinPitch;

    engineAudio.addEventListener('canplaythrough', () => {
        console.log('F1 Engine Sound berhasil dimuat.');
    });

    engineAudio.addEventListener('error', () => {
        console.error(
            'Gagal memuat audio:',
            CONFIG.audioPath
        );
    });

    engineAudio.addEventListener('ended', () => {
        if (engineAudio.loop) {
            engineAudio.currentTime = 0;
        }
    });
}

// Membuka izin audio melalui klik tombol Start.
// Audio tidak dibiarkan menyala ketika mobil diam.

function unlockEngineAudio() {

    if (!engineAudio) return;

    engineAudio.volume = 0;

    const playPromise = engineAudio.play();

    if (playPromise) {

        playPromise.then(() => {

            engineAudio.pause();
            engineAudio.currentTime = 0;
            engineAudio.volume = 0;

            engineSoundStarted = false;
            enginePlayPending = false;

        }).catch(error => {

            console.warn('Audio belum diizinkan browser:', error);

        });
    }
}

// Menyalakan mesin hanya ketika mobil bergerak.

function startEngineSound() {

    if (!engineAudio) return;
    if (!gameStarted || paused || raceFinished) return;
    if (Math.abs(speed) <= CONFIG.engineMinSpeed) return;

    if (
        engineSoundStarted ||
        enginePlayPending
    ) return;

    enginePlayPending = true;

    engineAudio.volume = 0;

    engineAudio.play()
        .then(() => {

            enginePlayPending = false;

            if (
                !gameStarted ||
                paused ||
                raceFinished ||
                Math.abs(speed) <= CONFIG.engineMinSpeed
            ) {

                engineAudio.pause();
                engineAudio.volume = 0;

                engineSoundStarted = false;

                return;
            }

            engineSoundStarted = true;

        })
        .catch(error => {

            enginePlayPending = false;

            engineSoundStarted = false;

            console.warn('Audio gagal diputar:', error);

        });
}

// Sistem suara mengikuti kecepatan mobil.

function updateEngineSound(delta = 0.016) {

    if (!engineAudio) return;

    // Kondisi game tidak aktif.
    if (
        !gameStarted ||
        paused ||
        raceFinished
    ) {

        stopEngineSound();

        return;
    }

    const currentSpeed = Math.abs(speed);

    // MOBIL BERHENTI = MESIN SENYAP TOTAL.
    if (currentSpeed <= CONFIG.engineMinSpeed) {

        engineAudio.volume = 0;

        engineAudio.pause();

        engineSoundStarted = false;

        enginePlayPending = false;

        return;
    }

    // Mobil bergerak: hidupkan mesin.
    if (
        engineAudio.paused &&
        !enginePlayPending
    ) {

        startEngineSound();
    }

    if (!engineSoundStarted) return;

    // Normalisasi kecepatan.
    const speedFactor = THREE.MathUtils.clamp(
        currentSpeed / CONFIG.maxSpeed,
        0,
        1
    );

    // Suara semakin tinggi ketika kecepatan naik.
    const targetPitch = THREE.MathUtils.lerp(
        CONFIG.engineMinPitch,
        CONFIG.engineMaxPitch,
        speedFactor
    );

    // Volume meningkat sesuai kecepatan.
    const targetVolume = THREE.MathUtils.lerp(
        CONFIG.engineMinVolume,
        CONFIG.engineMaxVolume,
        speedFactor
    );

    // Transisi suara lebih halus.
    const smooth = 1 - Math.exp(
        -CONFIG.engineSmoothness * delta
    );

    engineAudio.playbackRate = THREE.MathUtils.lerp(
        engineAudio.playbackRate,
        targetPitch,
        smooth
    );

    engineAudio.volume = THREE.MathUtils.lerp(
        engineAudio.volume,
        targetVolume,
        smooth
    );
}

function pauseEngineSound() {

    if (!engineAudio) return;

    engineAudio.volume = 0;
    engineAudio.pause();

    engineSoundStarted = false;
    enginePlayPending = false;
}

function resumeEngineSound() {

    if (!engineAudio || !gameStarted || paused) return;

    if (Math.abs(speed) > CONFIG.engineMinSpeed) {
        startEngineSound();
    }
}

function stopEngineSound() {

    if (!engineAudio) return;

    engineAudio.pause();

    engineAudio.volume = 0;
    engineAudio.playbackRate = CONFIG.engineMinPitch;

    engineSoundStarted = false;
    enginePlayPending = false;
}

/* =====================================================
   LOAD TRACK
===================================================== */

function loadTrack() {

    showMessage('Memuat Hungaroring 2020...');

    loader.load(
        CONFIG.trackPath,

        gltf => {

            trackRoot = gltf.scene;

            trackRoot.rotation.copy(CONFIG.trackRotation);
            trackRoot.position.copy(CONFIG.trackPosition);

            trackRoot.updateMatrixWorld(true);

            trackRoot.traverse(object => {

                if (!object.isMesh) return;

                object.castShadow = true;
                object.receiveShadow = true;

                if (object.material) {

                    const materials = Array.isArray(object.material)
                        ? object.material
                        : [object.material];

                    materials.forEach(material => {

                        if (material.map) {
                            material.map.colorSpace =
                                THREE.SRGBColorSpace;
                        }

                        if (material.emissiveMap) {
                            material.emissiveMap.colorSpace =
                                THREE.SRGBColorSpace;
                        }

                        material.needsUpdate = true;
                    });
                }
            });

            scene.add(trackRoot);

            trackRoot.updateMatrixWorld(true);

            trackLoaded = true;

            const bounds = new THREE.Box3().setFromObject(
                trackRoot
            );

            console.log('HUNGARORING BERHASIL DIMUAT');
            console.log('Track bounds:', bounds);

            console.log(
                'Track size:',
                bounds.getSize(new THREE.Vector3())
            );

            checkAssetsReady();
        },

        progress => {

            if (progress.total > 0) {

                const percent = Math.round(
                    progress.loaded / progress.total * 100
                );

                showMessage(
                    `Memuat sirkuit ${percent}%`
                );
            }
        },

        error => {

            console.error('Track error:', error);

            showMessage(
                'Gagal memuat Hungaroring. Periksa path GLB.'
            );
        }
    );
}

/* =====================================================
   LOAD CAR
===================================================== */

function loadCar() {

    showMessage('Memuat mobil Formula 1...');

    loader.load(
        CONFIG.carPath,

        gltf => {

            carModel = gltf.scene;

            carRoot = new THREE.Group();

            carRoot.add(carModel);

            carModel.updateMatrixWorld(true);

            const originalBounds = new THREE.Box3()
                .setFromObject(carModel);

            const originalSize = new THREE.Vector3();
            const originalCenter = new THREE.Vector3();

            originalBounds.getSize(originalSize);
            originalBounds.getCenter(originalCenter);

            console.log('Ukuran mobil asli:', originalSize);

            const horizontalSize = Math.max(
                originalSize.x,
                originalSize.z
            );

            if (horizontalSize <= 0) {

                showMessage('Ukuran model mobil tidak valid.');

                return;
            }

            const scale = CONFIG.carLength / horizontalSize;

            carModel.scale.setScalar(scale);

            carModel.position.set(
                -originalCenter.x * scale,
                -originalBounds.min.y * scale,
                -originalCenter.z * scale
            );

            carModel.traverse(object => {

                if (!object.isMesh) return;

                object.castShadow = true;
                object.receiveShadow = true;

                if (object.material) {

                    const materials = Array.isArray(object.material)
                        ? object.material
                        : [object.material];

                    materials.forEach(material => {

                        if (material.map) {
                            material.map.colorSpace =
                                THREE.SRGBColorSpace;
                        }

                        if (material.emissiveMap) {
                            material.emissiveMap.colorSpace =
                                THREE.SRGBColorSpace;
                        }

                        material.needsUpdate = true;
                    });
                }
            });

            carRoot.position.copy(CONFIG.startPosition);

            carRoot.rotation.set(
                0,
                CONFIG.startRotation,
                0
            );

            scene.add(carRoot);

            carRoot.updateMatrixWorld(true);

            carLoaded = true;

            console.log('MOBIL F1 BERHASIL DIMUAT');
            console.log('Skala mobil:', scale);

            checkAssetsReady();
        },

        undefined,

        error => {

            console.error('Car error:', error);

            showMessage(
                'Mobil gagal dimuat. Periksa formula_1_car.glb.'
            );
        }
    );
}

/* =====================================================
   GROUND SURFACE DETECTION
===================================================== */

function getTrackSurfaceHeight(x, z, referenceY) {

    if (!trackRoot) return null;

    const origin = new THREE.Vector3(
        x,
        Math.max(
            referenceY + CONFIG.groundRayHeight,
            CONFIG.startPosition.y + CONFIG.groundRayHeight
        ),
        z
    );

    groundRaycaster.set(origin, groundDirection);

    groundRaycaster.near = 0;
    groundRaycaster.far = CONFIG.groundRayDistance;

    const hits = groundRaycaster.intersectObject(
        trackRoot,
        true
    );

    if (hits.length === 0) return null;

    const validHits = [];

    for (const hit of hits) {

        if (!hit.face) continue;

        groundNormalMatrix.getNormalMatrix(
            hit.object.matrixWorld
        );

        groundNormal.copy(hit.face.normal);

        groundNormal.applyMatrix3(
            groundNormalMatrix
        ).normalize();

        if (groundNormal.y < 0.45) continue;

        if (hit.point.y > referenceY + 2) continue;

        validHits.push(hit);
    }

    if (validHits.length === 0) return null;

    validHits.sort(
        (a, b) => b.point.y - a.point.y
    );

    return validHits[0].point.y;
}

/* =====================================================
   FIND START SURFACE
===================================================== */

function findStartSurface() {

    if (!trackRoot) return false;

    trackRoot.updateMatrixWorld(true);

    const surfaceY = getTrackSurfaceHeight(
        startPoint.x,
        startPoint.z,
        CONFIG.startPosition.y
    );

    if (surfaceY !== null) {

        startPoint.y =
            surfaceY + CONFIG.groundClearance;

        CONFIG.startPosition.copy(startPoint);

        console.log('Start surface ditemukan:', surfaceY);

        return true;
    }

    console.warn(
        'Permukaan start tidak ditemukan. Menggunakan posisi fallback.'
    );

    return false;
}

/* =====================================================
   CAR GROUND ALIGNMENT
===================================================== */

function alignCarToGround(immediate = true) {

    if (!carRoot || !trackRoot || !carModel) return false;

    trackRoot.updateMatrixWorld(true);
    carRoot.updateMatrixWorld(true);

    const bounds = new THREE.Box3().setFromObject(carRoot);

    if (bounds.isEmpty()) return false;

    const size = bounds.getSize(new THREE.Vector3());
    const carBottom = bounds.min.y;

    const samplePoints = [
        {
            x: bounds.min.x + size.x * 0.22,
            z: bounds.min.z + size.z * 0.22
        },
        {
            x: bounds.max.x - size.x * 0.22,
            z: bounds.min.z + size.z * 0.22
        },
        {
            x: bounds.min.x + size.x * 0.22,
            z: bounds.max.z - size.z * 0.22
        },
        {
            x: bounds.max.x - size.x * 0.22,
            z: bounds.max.z - size.z * 0.22
        }
    ];

    const surfaceHeights = [];

    for (const point of samplePoints) {

        const surfaceY = getTrackSurfaceHeight(
            point.x,
            point.z,
            carBottom
        );

        if (surfaceY !== null) {
            surfaceHeights.push(surfaceY);
        }
    }

    if (surfaceHeights.length === 0) {

        const center = new THREE.Vector3();

        bounds.getCenter(center);

        const centerSurface = getTrackSurfaceHeight(
            center.x,
            center.z,
            carBottom
        );

        if (centerSurface !== null) {
            surfaceHeights.push(centerSurface);
        }
    }

    if (surfaceHeights.length === 0) {
        return false;
    }

    const averageSurface = surfaceHeights.reduce(
        (sum, value) => sum + value,
        0
    ) / surfaceHeights.length;

    const desiredBottom =
        averageSurface + CONFIG.groundClearance;

    const correction = desiredBottom - carBottom;

    if (immediate) {

        carRoot.position.y += correction;

    } else {

        carRoot.position.y +=
            correction * CONFIG.groundFollowSmoothness;
    }

    carRoot.updateMatrixWorld(true);

    return true;
}

/* =====================================================
   ASSET STATUS
===================================================== */

function checkAssetsReady() {

    if (!trackLoaded || !carLoaded) return;

    findStartSurface();

    resetRace();

    hideMessage();

    console.log('Semua model siap dimainkan.');

    console.log(
        'Posisi mobil:',
        carRoot.position
    );
}

/* =====================================================
   INPUT EVENTS
===================================================== */

function createEvents() {

    window.addEventListener('keydown', event => {

        keys[event.code] = true;

        if (
            event.code.startsWith('Arrow') ||
            event.code === 'Space'
        ) {
            event.preventDefault();
        }

        if (
            event.code === 'Escape' &&
            !event.repeat
        ) {
            togglePause();
        }
    });

    window.addEventListener('keyup', event => {
        keys[event.code] = false;
    });

    ui.start?.addEventListener('click', startGame);
    ui.resume?.addEventListener('click', resumeGame);
    ui.restart?.addEventListener('click', restartGame);
    ui.mainMenu?.addEventListener('click', returnToMenu);

    document.addEventListener('visibilitychange', () => {

        if (
            document.hidden &&
            gameStarted &&
            !paused
        ) {
            togglePause();
        }
    });
}

/* =====================================================
   GAME CONTROL
===================================================== */

function startGame() {

    if (!carLoaded || !trackLoaded) {

        showMessage(
            'Tunggu mobil dan sirkuit selesai dimuat.'
        );

        return;
    }

    resetRace();

    gameStarted = true;
    paused = false;
    raceFinished = false;

    ui.menu?.classList.add('hidden');
    ui.pauseMenu?.classList.add('hidden');
    ui.hud?.classList.remove('hidden');

    clock.getDelta();

    // Meminta izin audio melalui klik pengguna.
    // Mesin baru bersuara ketika mobil berjalan.
    unlockEngineAudio();
}

function resetRace() {

    if (!carRoot) return;

    speed = 0;
    gear = 1;
    rpm = 0;

    currentLap = 1;
    raceTime = 0;

    lapArmed = false;
    lastLapTrigger = 0;

    groundUpdateTimer = 0;

    stopEngineSound();

    carRoot.position.copy(startPoint);

    carRoot.rotation.set(
        0,
        CONFIG.startRotation,
        0
    );

    alignCarToGround(true);

    updateHUD();
    updateCamera(true);
}

function togglePause() {

    if (!gameStarted || raceFinished) return;

    if (paused) {

        resumeGame();

    } else {

        paused = true;

        pauseEngineSound();

        ui.pauseMenu?.classList.remove('hidden');
    }
}

function resumeGame() {

    if (!gameStarted || raceFinished) return;

    paused = false;

    ui.pauseMenu?.classList.add('hidden');

    clock.getDelta();

    resumeEngineSound();
}

function restartGame() {

    stopEngineSound();

    resetRace();

    gameStarted = true;
    paused = false;
    raceFinished = false;

    ui.menu?.classList.add('hidden');
    ui.pauseMenu?.classList.add('hidden');
    ui.hud?.classList.remove('hidden');

    clock.getDelta();
}

function returnToMenu() {

    gameStarted = false;
    paused = false;

    speed = 0;

    stopEngineSound();

    ui.pauseMenu?.classList.add('hidden');
    ui.hud?.classList.add('hidden');
    ui.menu?.classList.remove('hidden');

    if (carRoot) {

        carRoot.position.copy(startPoint);

        carRoot.rotation.y = CONFIG.startRotation;

        alignCarToGround(true);
    }

    updateHUD();
    updateCamera(true);
}

/* =====================================================
   CAR PHYSICS
===================================================== */

function updateCar(delta) {

    if (!carRoot) return;

    const forward =
        keys.KeyW || keys.ArrowUp;

    const backward =
        keys.KeyS || keys.ArrowDown;

    const left =
        keys.KeyA || keys.ArrowLeft;

    const right =
        keys.KeyD || keys.ArrowRight;

    let steering = 0;

    if (left) steering = 1;
    if (right) steering = -1;

    // ACCELERATION

    if (forward) {
        speed += CONFIG.acceleration * delta;
    }

    // BRAKING / REVERSE

    if (backward) {

        if (speed > 1) {

            speed -= CONFIG.braking * delta;

        } else {

            speed -= CONFIG.acceleration * 0.55 * delta;
        }
    }

    // DRAG

    if (!forward && !backward) {

        speed *= Math.max(
            0,
            1 - CONFIG.drag * delta
        );

        if (Math.abs(speed) < 0.15) {
            speed = 0;
        }
    }

    speed = THREE.MathUtils.clamp(
        speed,
        -CONFIG.reverseSpeed,
        CONFIG.maxSpeed
    );

    // STEERING

    const speedFactor = THREE.MathUtils.clamp(
        Math.abs(speed) / CONFIG.maxSpeed,
        0.15,
        1
    );

    if (Math.abs(speed) > 0.5) {

        carRoot.rotation.y +=
            steering *
            CONFIG.steering *
            speedFactor *
            delta *
            Math.sign(speed);
    }

    // FRONT DIRECTION = LOCAL +Z

    forwardDirection.set(
        Math.sin(carRoot.rotation.y),
        0,
        Math.cos(carRoot.rotation.y)
    );

    carRoot.position.addScaledVector(
        forwardDirection,
        speed * delta
    );

    // GROUND FOLLOW

    groundUpdateTimer += delta;

    if (
        groundUpdateTimer >=
        CONFIG.groundUpdateInterval
    ) {

        groundUpdateTimer = 0;

        alignCarToGround(false);
    }

    updateGear();
    updateLap();

    // AUDIO UPDATE - PENTING
    updateEngineSound(delta);
}

/* =====================================================
   GEAR SYSTEM
===================================================== */

function updateGear() {

    const currentSpeed = Math.abs(speed);

    if (currentSpeed < 18) gear = 1;
    else if (currentSpeed < 32) gear = 2;
    else if (currentSpeed < 47) gear = 3;
    else if (currentSpeed < 62) gear = 4;
    else if (currentSpeed < 78) gear = 5;
    else gear = 6;

    rpm = THREE.MathUtils.clamp(
        currentSpeed / CONFIG.maxSpeed * 100,
        0,
        100
    );
}

/* =====================================================
   LAP SYSTEM
===================================================== */

function updateLap() {

    if (!carRoot || raceFinished) return;

    const dx = carRoot.position.x - startPoint.x;
    const dz = carRoot.position.z - startPoint.z;

    const distance = Math.sqrt(
        dx * dx + dz * dz
    );

    if (distance > CONFIG.startLineRadius * 2) {
        lapArmed = true;
    }

    if (
        lapArmed &&
        distance < CONFIG.startLineRadius &&
        Math.abs(speed) > 2
    ) {

        const now = raceTime;

        if (now - lastLapTrigger > 8) {

            currentLap++;

            lapArmed = false;
            lastLapTrigger = now;

            if (currentLap > CONFIG.totalLaps) {

                finishRace();

                return;
            }

            console.log('Lap:', currentLap);
        }
    }
}

/* =====================================================
   CAMERA FOLLOW
===================================================== */

function updateCamera(
    immediate = false,
    delta = 0.016
) {

    if (!carRoot || !camera) return;

    cameraBehind.set(
        -Math.sin(carRoot.rotation.y),
        0,
        -Math.cos(carRoot.rotation.y)
    );

    cameraDesired.copy(carRoot.position);

    cameraDesired.addScaledVector(
        cameraBehind,
        CONFIG.cameraDistance
    );

    cameraDesired.y += CONFIG.cameraHeight;

    cameraTarget.copy(carRoot.position);

    cameraTarget.y += CONFIG.cameraLookHeight;

    if (immediate) {

        camera.position.copy(cameraDesired);

    } else {

        const smooth = 1 - Math.exp(
            -CONFIG.cameraSmoothness * delta
        );

        camera.position.lerp(
            cameraDesired,
            smooth
        );
    }

    camera.lookAt(cameraTarget);
}

/* =====================================================
   HUD
===================================================== */

function updateHUD() {

    const kmh = Math.round(
        Math.abs(speed) * 3.6
    );

    if (ui.speed) {
        ui.speed.textContent = kmh;
    }

    if (ui.gear) {
        ui.gear.textContent = gear;
    }

    if (ui.lap) {

        ui.lap.textContent =
            `${Math.min(currentLap, CONFIG.totalLaps)} / ${CONFIG.totalLaps}`;
    }

    if (ui.time) {
        ui.time.textContent = formatTime(raceTime);
    }

    if (ui.rpm) {
        ui.rpm.style.width = `${rpm}%`;
    }

    if (ui.position) {
        ui.position.textContent = '1';
    }
}

function formatTime(seconds) {

    const minutes = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);

    const hundredths = Math.floor(
        (seconds % 1) * 100
    );

    return (
        String(minutes).padStart(2, '0') +
        ':' +
        String(secs).padStart(2, '0') +
        '.' +
        String(hundredths).padStart(2, '0')
    );
}

/* =====================================================
   FINISH
===================================================== */

function finishRace() {

    raceFinished = true;
    gameStarted = false;

    speed = 0;

    stopEngineSound();

    showMessage('BALAPAN SELESAI!');

    console.log(
        'FINISH TIME:',
        formatTime(raceTime)
    );

    updateHUD();
}

/* =====================================================
   MESSAGE
===================================================== */

function showMessage(message) {

    if (!ui.error) {
        console.log(message);
        return;
    }

    ui.error.textContent = message;
    ui.error.classList.remove('hidden');
}

function hideMessage() {
    ui.error?.classList.add('hidden');
}

/* =====================================================
   RESIZE
===================================================== */

function onResize() {

    if (!camera || !renderer) return;

    const width =
        ui.container.clientWidth ||
        window.innerWidth;

    const height =
        ui.container.clientHeight ||
        window.innerHeight;

    camera.aspect = width / height;

    camera.updateProjectionMatrix();

    renderer.setSize(width, height);

    renderer.setPixelRatio(
        Math.min(
            window.devicePixelRatio,
            CONFIG.maxPixelRatio
        )
    );
}

/* =====================================================
   MAIN LOOP
===================================================== */

function animate() {

    requestAnimationFrame(animate);

    const delta = Math.min(
        clock.getDelta(),
        0.05
    );

    if (
        gameStarted &&
        !paused &&
        !raceFinished
    ) {

        raceTime += delta;

        updateCar(delta);

        updateHUD();
    }

    if (
        gameStarted &&
        carRoot &&
        !paused
    ) {

        updateCamera(false, delta);
    }

    renderer.render(scene, camera);
}
