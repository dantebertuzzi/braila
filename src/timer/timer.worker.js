import { DEFAULT_STUDY_TIME_MIN, DEFAULT_BREAK_TIME_MIN } from './timerConstants.js';

const TICK_MS = 250;

let intervalId = null;
let endTime = 0;
let remainingMs = DEFAULT_STUDY_TIME_MIN * 60 * 1000;
let studyTime = DEFAULT_STUDY_TIME_MIN;
let breakTime = DEFAULT_BREAK_TIME_MIN;
let isBreak = false;
let lastMinutes = -1;
let lastSeconds = -1;

function clearTimer() {
  if (intervalId !== null) {
    clearInterval(intervalId);
    intervalId = null;
  }
}

function emitTime(totalSec) {
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  if (minutes === lastMinutes && seconds === lastSeconds) return;
  lastMinutes = minutes;
  lastSeconds = seconds;
  self.postMessage({ type: 'update', minutes, seconds });
}

function startTimer(startMinutes, startSeconds, resume = false) {
  clearTimer();
  if (!resume || remainingMs <= 0) {
    remainingMs = (startMinutes * 60 + startSeconds) * 1000;
  }
  const initialSec = Math.ceil(remainingMs / 1000);
  lastMinutes = Math.floor(initialSec / 60);
  lastSeconds = initialSec % 60;
  endTime = Date.now() + remainingMs;

  intervalId = setInterval(() => {
    const leftMs = Math.max(0, endTime - Date.now());
    remainingMs = leftMs;

    if (leftMs <= 0) {
      clearTimer();
      emitTime(0);
      const nextIsBreak = !isBreak;
      isBreak = nextIsBreak;
      remainingMs = (isBreak ? breakTime : studyTime) * 60 * 1000;
      self.postMessage({ type: 'cycleComplete', isBreak });
      return;
    }

    emitTime(Math.ceil(leftMs / 1000));
  }, TICK_MS);
}

self.onmessage = function (e) {
  const data = e.data;
  switch (data.command) {
    case 'start':
      startTimer(data.minutes, data.seconds, Boolean(data.resume));
      break;
    case 'pause':
      if (intervalId !== null) {
        remainingMs = Math.max(0, endTime - Date.now());
        clearTimer();
      }
      break;
    case 'stop':
      clearTimer();
      isBreak = false;
      studyTime = data.studyTime;
      remainingMs = studyTime * 60 * 1000;
      lastMinutes = -1;
      lastSeconds = -1;
      emitTime(studyTime * 60);
      break;
    case 'updateSettings':
      studyTime = data.studyTime;
      breakTime = data.breakTime;
      if (!isBreak && intervalId === null) {
        remainingMs = studyTime * 60 * 1000;
      }
      break;
  }
};
