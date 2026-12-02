const initialDuration = 25 * 60;
const ringCircumference = 2 * Math.PI * 146;
const defaultMilestones = [
	{ seconds: 300, message: "" },
	{ seconds: 60, message: "" },
	{ seconds: 10, message: "" },
];

const BUILTIN_VOICE = "hoaimy";
const STORAGE_KEY = "nhipgio.state.v1";
const TTS_CACHE_PREFIX = "nhipgio.tts.v1:";
const SILENCE_SRC = "audio/silence.wav";
const REMOTE_TTS_URL = "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=vi&q=";

const capacitor = window.Capacitor;
const isNativeApp = Boolean(capacitor && typeof capacitor.isNativePlatform === "function" && capacitor.isNativePlatform());
const nativePlugins = (capacitor && capacitor.Plugins) || {};

const elements = {
	minutesInput: document.querySelector("#minutesInput"),
	secondsInput: document.querySelector("#secondsInput"),
	timeText: document.querySelector("#timeText"),
	displayLabel: document.querySelector("#displayLabel"),
	timerDisplay: document.querySelector("#timerDisplay"),
	ringProgress: document.querySelector("#ringProgress"),
	linearProgress: document.querySelector("#linearProgress"),
	startButton: document.querySelector("#startButton"),
	startButtonText: document.querySelector("#startButtonText"),
	resetButton: document.querySelector("#resetButton"),
	statusText: document.querySelector("#statusText"),
	milestoneList: document.querySelector("#milestoneList"),
	milestoneCount: document.querySelector("#milestoneCount"),
	milestoneForm: document.querySelector("#milestoneForm"),
	milestoneMinutes: document.querySelector("#milestoneMinutes"),
	milestoneSeconds: document.querySelector("#milestoneSeconds"),
	milestoneMessage: document.querySelector("#milestoneMessage"),
	voiceToggle: document.querySelector("#voiceToggle"),
	voiceSelect: document.querySelector("#voiceSelect"),
	voiceDescription: document.querySelector("#voiceDescription"),
	testVoiceButton: document.querySelector("#testVoiceButton"),
};

let durationSeconds = initialDuration;
let remainingMilliseconds = initialDuration * 1000;
let endTime = 0;
let ticker = null;
let milestones = [...defaultMilestones];
let announcedMilestones = new Set();
let voices = [];
let isRunning = false;

function formatTime(totalSeconds) {
	const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
	const seconds = (totalSeconds % 60).toString().padStart(2, "0");
	return `${minutes}:${seconds}`;
}

function setStatus(status) {
	elements.statusText.textContent = status;
}

function clearChildren(element) {
	while (element.firstChild) element.removeChild(element.firstChild);
}

function updateDisplay() {
	const remainingSeconds = Math.ceil(remainingMilliseconds / 1000);
	const progress = durationSeconds > 0 ? remainingMilliseconds / (durationSeconds * 1000) : 0;
	elements.timeText.textContent = formatTime(remainingSeconds);
	elements.timeText.dateTime = `PT${Math.floor(remainingSeconds / 60)}M${remainingSeconds % 60}S`;
	elements.ringProgress.style.strokeDasharray = `${ringCircumference}`;
	elements.ringProgress.style.strokeDashoffset = `${ringCircumference * (1 - progress)}`;
	elements.linearProgress.style.transform = `scaleX(${progress})`;
}

/* ---------- Thời gian thành lời ---------- */

function timeParts(totalSeconds) {
	return [
		[Math.floor(totalSeconds / 3600), "gio", "giờ"],
		[Math.floor((totalSeconds % 3600) / 60), "phut", "phút"],
		[totalSeconds % 60, "giay", "giây"],
	].filter((part) => part[0] > 0);
}

// Câu nhắc dùng tối đa hai đơn vị; nếu có cả giờ, phút, giây thì bỏ phần giây cho gọn.
function spokenParts(totalSeconds) {
	const parts = timeParts(totalSeconds);
	return parts.length > 2 ? parts.slice(0, 2) : parts;
}

function timePhrase(totalSeconds) {
	return spokenParts(totalSeconds).map((part) => `${part[0]} ${part[2]}`).join(" ");
}

function clipPath(name) {
	return `audio/voice/${name}.mp3`;
}

// Ghép từ các file giọng HoaiMy có sẵn: "Còn 5 phút nữa." hoặc "Còn 1 phút," + "30 giây nữa."
function timeClips(totalSeconds) {
	const parts = spokenParts(totalSeconds);
	if (parts.length === 0) return [];
	if (parts.length === 1) return [clipPath(`con-${parts[0][0]}-${parts[0][1]}-nua`)];
	return [clipPath(`con-${parts[0][0]}-${parts[0][1]}`), clipPath(`${parts[1][0]}-${parts[1][1]}-nua`)];
}

function milestoneAnnouncement(milestone) {
	if (milestone.message) return milestone.message;
	return `Còn ${timePhrase(milestone.seconds)} nữa.`;
}

/* ---------- Lưu trữ ---------- */

function readStorage(key) {
	try {
		return window.localStorage.getItem(key);
	} catch (error) {
		return null;
	}
}

function writeStorage(key, value) {
	try {
		window.localStorage.setItem(key, value);
		return true;
	} catch (error) {
		return false;
	}
}

function saveState() {
	writeStorage(STORAGE_KEY, JSON.stringify({ durationSeconds, milestones, voiceEnabled: elements.voiceToggle.checked }));
}

function loadState() {
	const raw = readStorage(STORAGE_KEY);
	if (!raw) return;
	try {
		const state = JSON.parse(raw);
		if (Array.isArray(state.milestones)) {
			milestones = state.milestones
				.filter((milestone) => milestone && Number.isFinite(milestone.seconds) && milestone.seconds > 0 && milestone.seconds < 24 * 60 * 60)
				.map((milestone) => ({ seconds: Math.floor(milestone.seconds), message: String(milestone.message || "").slice(0, 80) }));
		}
		if (Number.isFinite(state.durationSeconds) && state.durationSeconds > 0) {
			durationSeconds = Math.min(24 * 60 * 60, Math.floor(state.durationSeconds));
		}
		if (typeof state.voiceEnabled === "boolean") elements.voiceToggle.checked = state.voiceEnabled;
	} catch (error) {
		// Dữ liệu hỏng: dùng mặc định.
	}
}

/* ---------- Phát âm thanh ---------- */

// Chỉ dùng một thẻ audio: lần chạm đầu tiên "mở khóa" nó, sau đó bộ đếm giờ phát được câu nhắc.
// Khi đồng hồ chạy mà không có câu nhắc, thẻ này lặp âm thanh im lặng để iOS không ngưng app khi khóa màn hình.
const player = new Audio();
player.preload = "auto";
let playQueue = [];
let keepAlive = false;
let audioUnlocked = false;

function playSource(src, loop) {
	player.loop = loop;
	player.src = src;
	const result = player.play();
	if (result && typeof result.catch === "function") result.catch(() => {});
}

function playNext() {
	const next = playQueue.shift();
	if (next) {
		playSource(next, false);
	} else if (keepAlive) {
		playSource(SILENCE_SRC, true);
	}
}

player.addEventListener("ended", playNext);
player.addEventListener("error", () => {
	if (!player.loop) playNext();
});

function unlockAudio() {
	if (audioUnlocked) return;
	audioUnlocked = true;
	if (playQueue.length === 0) playSource(SILENCE_SRC, false);
}

function setKeepAlive(enabled) {
	keepAlive = enabled;
	if (enabled) {
		if (playQueue.length === 0 && (player.paused || player.ended)) playSource(SILENCE_SRC, true);
	} else if (player.loop) {
		player.loop = false;
		player.pause();
	}
}

function playClips(sources) {
	if (!sources.length) return;
	if ("speechSynthesis" in window) window.speechSynthesis.cancel();
	playQueue = sources.slice();
	playNext();
}

/* ---------- Giọng cho lời nhắc tự gõ ---------- */

function cachedSpeech(text) {
	return readStorage(TTS_CACHE_PREFIX + text);
}

function arrayBufferToBase64(buffer) {
	const bytes = new Uint8Array(buffer);
	let binary = "";
	for (let index = 0; index < bytes.length; index += 0x8000) {
		binary += String.fromCharCode.apply(null, bytes.subarray(index, index + 0x8000));
	}
	return window.btoa(binary);
}

async function downloadSpeech(text) {
	if (isNativeApp && nativePlugins.CapacitorHttp) {
		// Trong app gọi thẳng qua HTTP native nên không vướng CORS.
		const response = await nativePlugins.CapacitorHttp.get({
			url: REMOTE_TTS_URL + encodeURIComponent(text),
			responseType: "blob",
			headers: { "User-Agent": "Mozilla/5.0" },
		});
		if (response.status !== 200 || !response.data) throw new Error(`TTS ${response.status}`);
		return response.data;
	}
	// Bản web gọi qua _worker.js cùng tên miền.
	const response = await fetch(`api/tts?q=${encodeURIComponent(text)}`);
	if (!response.ok) throw new Error(`TTS ${response.status}`);
	return arrayBufferToBase64(await response.arrayBuffer());
}

const pendingDownloads = new Map();

// Tải giọng một lần khi có mạng, lưu vào máy để lúc nhắc phát được offline.
function prepareSpeech(text) {
	if (!text || cachedSpeech(text)) return Promise.resolve(true);
	if (pendingDownloads.has(text)) return pendingDownloads.get(text);
	const task = downloadSpeech(text)
		.then((base64) => writeStorage(TTS_CACHE_PREFIX + text, `data:audio/mpeg;base64,${base64}`))
		.catch(() => false)
		.then((saved) => {
			pendingDownloads.delete(text);
			renderMilestones();
			return saved;
		});
	pendingDownloads.set(text, task);
	renderMilestones();
	return task;
}

function prepareAllSpeech() {
	milestones.forEach((milestone) => {
		if (milestone.message) prepareSpeech(milestone.message);
	});
}

/* ---------- Giọng của máy (nếu có) ---------- */

function deviceVoice() {
	const selected = elements.voiceSelect.value;
	if (selected === BUILTIN_VOICE) return null;
	return voices.find((voice) => voice.voiceURI === selected) || null;
}

function speakWithDevice(message, voice) {
	playQueue = [];
	window.speechSynthesis.cancel();
	const utterance = new SpeechSynthesisUtterance(message);
	utterance.lang = "vi-VN";
	utterance.voice = voice;
	utterance.rate = 0.92;
	utterance.pitch = 1.04;
	window.speechSynthesis.speak(utterance);
}

function populateVoices() {
	const allVoices = "speechSynthesis" in window ? window.speechSynthesis.getVoices() : [];
	voices = allVoices.filter((voice) => (voice.lang || "").toLowerCase().replace("_", "-").startsWith("vi"));
	voices.sort((first, second) => first.name.localeCompare(second.name));
	const selectedVoice = elements.voiceSelect.value;
	clearChildren(elements.voiceSelect);
	elements.voiceSelect.add(new Option("HoaiMy · giọng nữ có sẵn trong app", BUILTIN_VOICE));
	voices.forEach((voice) => {
		elements.voiceSelect.add(new Option(`Giọng của máy: ${voice.name} (${voice.lang})`, voice.voiceURI));
	});
	elements.voiceSelect.value = voices.some((voice) => voice.voiceURI === selectedVoice) ? selectedVoice : BUILTIN_VOICE;
	elements.voiceDescription.textContent = "Tiếng Việt · đọc được cả khi máy không có giọng Việt";
}

/* ---------- Đọc câu nhắc ---------- */

function speakMilestone(milestone) {
	if (!elements.voiceToggle.checked) return;
	const device = deviceVoice();
	if (device) {
		speakWithDevice(milestoneAnnouncement(milestone), device);
		return;
	}
	if (milestone.message) {
		const cached = cachedSpeech(milestone.message);
		if (cached) {
			playClips([cached]);
			return;
		}
		prepareSpeech(milestone.message);
	}
	// Lời nhắc tự gõ chưa tải được giọng (chưa có mạng): vẫn đọc thời gian còn lại.
	playClips(timeClips(milestone.seconds));
}

function speakFixed(clipName, text) {
	if (!elements.voiceToggle.checked) return;
	const device = deviceVoice();
	if (device) {
		speakWithDevice(text, device);
		return;
	}
	playClips([clipPath(clipName)]);
}

/* ---------- Thông báo khi khóa máy (chỉ trong app iOS) ---------- */

const notifications = nativePlugins.LocalNotifications;
let scheduledNotifications = [];

// Chỉ đặt lịch khi app xuống nền, để lúc đang mở app không bị nhắc hai lần.
async function scheduleNotifications() {
	if (!isNativeApp || !notifications || !isRunning) return;
	const remaining = Math.max(0, endTime - performance.now());
	const now = Date.now();
	const items = milestones
		.filter((milestone) => !announcedMilestones.has(milestone) && milestone.seconds * 1000 < remaining)
		.map((milestone, index) => ({
			id: index + 1,
			title: "Nhịp Giờ",
			body: milestoneAnnouncement(milestone),
			schedule: { at: new Date(now + remaining - milestone.seconds * 1000) },
		}));
	items.push({ id: 999, title: "Nhịp Giờ", body: "Hết giờ. Bạn đã hoàn thành.", schedule: { at: new Date(now + remaining) } });
	try {
		await notifications.schedule({ notifications: items });
		scheduledNotifications = items.map((item) => ({ id: item.id }));
	} catch (error) {
		scheduledNotifications = [];
	}
}

async function cancelNotifications() {
	if (!notifications || scheduledNotifications.length === 0) return;
	const pending = scheduledNotifications;
	scheduledNotifications = [];
	try {
		await notifications.cancel({ notifications: pending });
	} catch (error) {
		// Không còn gì để hủy.
	}
}

let notificationPermissionAsked = false;

function requestNotificationPermission() {
	if (!isNativeApp || !notifications || notificationPermissionAsked) return;
	notificationPermissionAsked = true;
	notifications.requestPermissions().catch(() => {});
}

document.addEventListener("visibilitychange", () => {
	if (document.hidden) {
		scheduleNotifications();
	} else {
		cancelNotifications();
	}
});

/* ---------- Mốc nhắc ---------- */

function renderMilestones() {
	clearChildren(elements.milestoneList);
	elements.milestoneCount.textContent = `${milestones.length} mốc`;
	const orderedMilestones = [...milestones].sort((first, second) => second.seconds - first.seconds);

	if (orderedMilestones.length === 0) {
		const empty = document.createElement("li");
		empty.className = "empty-milestones";
		empty.textContent = "Chưa có mốc nhắc nào.";
		elements.milestoneList.append(empty);
		return;
	}

	orderedMilestones.forEach((milestone) => {
		const item = document.createElement("li");
		item.className = "milestone-item";
		const time = document.createElement("span");
		time.className = "milestone-time";
		time.textContent = formatTime(milestone.seconds);
		const message = document.createElement("span");
		message.className = "milestone-copy";
		let label = milestone.message || `Còn ${timePhrase(milestone.seconds)}`;
		if (milestone.message && !cachedSpeech(milestone.message)) {
			label += pendingDownloads.has(milestone.message) ? " · đang tải giọng…" : " · chưa có giọng, cần mạng";
		}
		message.textContent = label;
		const remove = document.createElement("button");
		remove.className = "milestone-remove";
		remove.type = "button";
		remove.textContent = "×";
		remove.setAttribute("aria-label", `Xóa mốc ${formatTime(milestone.seconds)}`);
		remove.addEventListener("click", () => {
			milestones = milestones.filter((candidate) => candidate !== milestone);
			announcedMilestones.delete(milestone);
			saveState();
			renderMilestones();
		});
		item.append(time, message, remove);
		elements.milestoneList.append(item);
	});
}

/* ---------- Đồng hồ ---------- */

function finishTimer() {
	clearInterval(ticker);
	ticker = null;
	isRunning = false;
	remainingMilliseconds = 0;
	updateDisplay();
	elements.displayLabel.textContent = "Bạn đã hoàn thành";
	elements.startButtonText.textContent = "Bắt đầu lại";
	setStatus("Hoàn thành");
	setKeepAlive(false);
	speakFixed("het-gio", "Hết giờ. Bạn đã hoàn thành.");
}

function tick() {
	const previousSeconds = Math.ceil(remainingMilliseconds / 1000);
	remainingMilliseconds = Math.max(0, endTime - performance.now());
	const currentSeconds = Math.ceil(remainingMilliseconds / 1000);
	updateDisplay();

	milestones.forEach((milestone) => {
		if (previousSeconds > milestone.seconds && currentSeconds <= milestone.seconds && !announcedMilestones.has(milestone)) {
			announcedMilestones.add(milestone);
			speakMilestone(milestone);
		}
	});

	if (remainingMilliseconds <= 0) finishTimer();
}

function stopTicker() {
	clearInterval(ticker);
	ticker = null;
	isRunning = false;
	setKeepAlive(false);
	cancelNotifications();
}

function startOrPause() {
	unlockAudio();
	requestNotificationPermission();

	if (isRunning) {
		remainingMilliseconds = Math.max(0, endTime - performance.now());
		stopTicker();
		elements.startButtonText.textContent = "Tiếp tục";
		elements.displayLabel.textContent = "Đã tạm dừng";
		setStatus("Đang tạm dừng");
		updateDisplay();
		return;
	}

	if (remainingMilliseconds <= 0) {
		remainingMilliseconds = durationSeconds * 1000;
		announcedMilestones.clear();
	}
	if (remainingMilliseconds <= 0) return;

	isRunning = true;
	endTime = performance.now() + remainingMilliseconds;
	elements.displayLabel.textContent = "Một khoảng tập trung";
	elements.startButtonText.textContent = "Tạm dừng";
	setStatus("Đang chạy");
	setKeepAlive(true);
	tick();
	ticker = window.setInterval(tick, 100);
}

function resetTimer() {
	stopTicker();
	remainingMilliseconds = durationSeconds * 1000;
	announcedMilestones.clear();
	elements.startButtonText.textContent = "Bắt đầu";
	elements.displayLabel.textContent = "Một khoảng tập trung";
	setStatus("Sẵn sàng");
	updateDisplay();
}

function applyDuration(seconds) {
	durationSeconds = Math.max(0, Math.min(24 * 60 * 60, Math.floor(seconds)));
	elements.minutesInput.value = Math.floor(durationSeconds / 60).toString();
	elements.secondsInput.value = (durationSeconds % 60).toString().padStart(2, "0");
	elements.displayLabel.textContent = "Một khoảng tập trung";
	document.querySelectorAll(".preset-button").forEach((button) => {
		button.classList.toggle("is-selected", Number(button.dataset.minutes) * 60 === durationSeconds);
	});
	saveState();
	resetTimer();
}

elements.startButton.addEventListener("click", startOrPause);
elements.resetButton.addEventListener("click", resetTimer);
document.querySelectorAll(".preset-button").forEach((button) => {
	button.addEventListener("click", () => applyDuration(Number(button.dataset.minutes) * 60));
});

function readDurationInputs() {
	const minutes = Math.max(0, Number.parseInt(elements.minutesInput.value, 10) || 0);
	const seconds = Math.max(0, Math.min(59, Number.parseInt(elements.secondsInput.value, 10) || 0));
	applyDuration(minutes * 60 + seconds);
}

elements.minutesInput.addEventListener("change", readDurationInputs);
elements.secondsInput.addEventListener("change", readDurationInputs);

document.querySelectorAll(".display-option").forEach((button) => {
	button.addEventListener("click", () => {
		elements.timerDisplay.classList.remove("mode-ring", "mode-digital", "mode-minimal");
		elements.timerDisplay.classList.add(`mode-${button.dataset.mode}`);
		document.querySelectorAll(".display-option").forEach((option) => {
			const isActive = option === button;
			option.classList.toggle("is-active", isActive);
			option.setAttribute("aria-pressed", String(isActive));
		});
	});
});

elements.milestoneForm.addEventListener("submit", (event) => {
	event.preventDefault();
	const minutes = Math.max(0, Number.parseInt(elements.milestoneMinutes.value, 10) || 0);
	const seconds = Math.max(0, Math.min(59, Number.parseInt(elements.milestoneSeconds.value, 10) || 0));
	const totalSeconds = minutes * 60 + seconds;
	if (totalSeconds <= 0 || totalSeconds >= 24 * 60 * 60) {
		elements.milestoneMinutes.focus();
		return;
	}
	const duplicate = milestones.some((milestone) => milestone.seconds === totalSeconds);
	if (duplicate) {
		elements.milestoneSeconds.setCustomValidity("Mốc thời gian này đã có.");
		elements.milestoneSeconds.reportValidity();
		elements.milestoneSeconds.setCustomValidity("");
		return;
	}
	const message = elements.milestoneMessage.value.trim();
	milestones.push({ seconds: totalSeconds, message });
	announcedMilestones.clear();
	elements.milestoneMinutes.value = "";
	elements.milestoneSeconds.value = "";
	elements.milestoneMessage.value = "";
	saveState();
	renderMilestones();
	if (message) prepareSpeech(message);
});

document.querySelectorAll(".milestone-time-fields input").forEach((input) => {
	input.addEventListener("input", () => input.setCustomValidity(""));
});

elements.voiceToggle.addEventListener("change", saveState);
elements.testVoiceButton.addEventListener("click", () => {
	unlockAudio();
	speakFixed("xin-chao", "Xin chào, đây là giọng nhắc giờ của bạn.");
});

populateVoices();
if ("speechSynthesis" in window) {
	// Safari trên iOS không phải lúc nào cũng phát "voiceschanged", nên hỏi lại vài lần.
	if (typeof window.speechSynthesis.addEventListener === "function") {
		window.speechSynthesis.addEventListener("voiceschanged", populateVoices);
	} else {
		window.speechSynthesis.onvoiceschanged = populateVoices;
	}
	[500, 1500, 4000].forEach((delay) => window.setTimeout(populateVoices, delay));
}
window.addEventListener("online", prepareAllSpeech);

loadState();
applyDuration(durationSeconds);
renderMilestones();
prepareAllSpeech();
elements.ringProgress.style.strokeDasharray = `${ringCircumference}`;
updateDisplay();
