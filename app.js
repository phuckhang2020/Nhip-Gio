const initialDuration = 25 * 60;
const ringCircumference = 2 * Math.PI * 146;
const defaultMilestones = [
	{ seconds: 300, message: "" },
	{ seconds: 60, message: "" },
	{ seconds: 10, message: "" },
];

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

function updateDisplay() {
	const remainingSeconds = Math.ceil(remainingMilliseconds / 1000);
	const progress = durationSeconds > 0 ? remainingMilliseconds / (durationSeconds * 1000) : 0;
	elements.timeText.textContent = formatTime(remainingSeconds);
	elements.timeText.dateTime = `PT${Math.floor(remainingSeconds / 60)}M${remainingSeconds % 60}S`;
	elements.ringProgress.style.strokeDasharray = `${ringCircumference}`;
	elements.ringProgress.style.strokeDashoffset = `${ringCircumference * (1 - progress)}`;
	elements.linearProgress.style.transform = `scaleX(${progress})`;
}

function renderMilestones() {
	elements.milestoneList.replaceChildren();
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
		message.textContent = milestone.message || `Còn ${milestone.seconds >= 60 ? `${Math.floor(milestone.seconds / 60)} phút` : `${milestone.seconds} giây`}`;
		const remove = document.createElement("button");
		remove.className = "milestone-remove";
		remove.type = "button";
		remove.textContent = "×";
		remove.setAttribute("aria-label", `Xóa mốc ${formatTime(milestone.seconds)}`);
		remove.addEventListener("click", () => {
			milestones = milestones.filter((candidate) => candidate !== milestone);
			announcedMilestones.delete(milestone);
			renderMilestones();
		});
		item.append(time, message, remove);
		elements.milestoneList.append(item);
	});
}

function chooseDefaultVoice() {
	return voices.find((voice) => /hoai\s?my/i.test(voice.name))
		|| voices.find((voice) => /female|woman|linh/i.test(voice.name))
		|| voices[0];
}

function populateVoices() {
	if (!("speechSynthesis" in window)) {
		elements.voiceSelect.replaceChildren(new Option("Không hỗ trợ trên thiết bị này", "auto"));
		elements.voiceToggle.checked = false;
		elements.voiceToggle.disabled = true;
		elements.testVoiceButton.disabled = true;
		elements.voiceDescription.textContent = "Trình duyệt chưa hỗ trợ đọc văn bản.";
		return;
	}

	const allVoices = window.speechSynthesis.getVoices();
	voices = allVoices.filter((voice) => voice.lang.toLowerCase().startsWith("vi"));
	voices.sort((first, second) => {
		const score = (voice) => (/hoai\s?my/i.test(voice.name) ? 0 : /female|woman|linh/i.test(voice.name) ? 1 : 2);
		return score(first) - score(second) || first.name.localeCompare(second.name);
	});
	const selectedVoice = elements.voiceSelect.value;
	elements.voiceSelect.replaceChildren(new Option("Tự chọn giọng nữ miền Nam", "auto"));
	voices.forEach((voice) => {
		elements.voiceSelect.add(new Option(`${voice.name} (${voice.lang})`, voice.voiceURI));
	});
	if (selectedVoice !== "auto" && voices.some((voice) => voice.voiceURI === selectedVoice)) {
		elements.voiceSelect.value = selectedVoice;
	}
	elements.voiceDescription.textContent = voices.length
		? "Tiếng Việt · ưu tiên giọng nữ miền Nam"
		: "Chưa tìm thấy giọng Việt cài trên thiết bị.";
}

function speak(message) {
	if (!elements.voiceToggle.checked || !("speechSynthesis" in window)) return;
	window.speechSynthesis.cancel();
	const utterance = new SpeechSynthesisUtterance(message);
	utterance.lang = "vi-VN";
	const selectedVoice = elements.voiceSelect.value;
	utterance.voice = selectedVoice === "auto"
		? chooseDefaultVoice()
		: voices.find((voice) => voice.voiceURI === selectedVoice) || chooseDefaultVoice();
	utterance.rate = 0.92;
	utterance.pitch = 1.04;
	window.speechSynthesis.speak(utterance);
}

function milestoneAnnouncement(milestone) {
	if (milestone.message) return milestone.message;
	if (milestone.seconds >= 60 && milestone.seconds % 60 === 0) {
		return `Còn ${milestone.seconds / 60} phút nữa.`;
	}
	return `Còn ${milestone.seconds} giây nữa.`;
}

function finishTimer() {
	clearInterval(ticker);
	ticker = null;
	isRunning = false;
	remainingMilliseconds = 0;
	updateDisplay();
	elements.displayLabel.textContent = "Bạn đã hoàn thành";
	elements.startButtonText.textContent = "Bắt đầu lại";
	setStatus("Hoàn thành");
	speak("Hết giờ. Bạn đã hoàn thành.");
}

function tick() {
	const previousSeconds = Math.ceil(remainingMilliseconds / 1000);
	remainingMilliseconds = Math.max(0, endTime - performance.now());
	const currentSeconds = Math.ceil(remainingMilliseconds / 1000);
	updateDisplay();

	milestones.forEach((milestone) => {
		if (previousSeconds > milestone.seconds && currentSeconds <= milestone.seconds && !announcedMilestones.has(milestone)) {
			announcedMilestones.add(milestone);
			speak(milestoneAnnouncement(milestone));
		}
	});

	if (remainingMilliseconds <= 0) finishTimer();
}

function startOrPause() {
	if (isRunning) {
		remainingMilliseconds = Math.max(0, endTime - performance.now());
		clearInterval(ticker);
		ticker = null;
		isRunning = false;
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
	tick();
	ticker = window.setInterval(tick, 100);
}

function resetTimer() {
	clearInterval(ticker);
	ticker = null;
	isRunning = false;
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
	milestones.push({ seconds: totalSeconds, message: elements.milestoneMessage.value.trim() });
	announcedMilestones.clear();
	elements.milestoneMinutes.value = "";
	elements.milestoneSeconds.value = "";
	elements.milestoneMessage.value = "";
	renderMilestones();
});

document.querySelectorAll(".milestone-time-fields input").forEach((input) => {
	input.addEventListener("input", () => input.setCustomValidity(""));
});

elements.testVoiceButton.addEventListener("click", () => speak("Xin chào, đây là giọng nhắc giờ của bạn."));
if ("speechSynthesis" in window) {
	populateVoices();
	window.speechSynthesis.addEventListener("voiceschanged", populateVoices);
} else {
	populateVoices();
}

renderMilestones();
elements.ringProgress.style.strokeDasharray = `${ringCircumference}`;
updateDisplay();