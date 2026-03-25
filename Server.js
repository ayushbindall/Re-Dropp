const express = require("express");
const cors = require("cors");
const { SerialPort, ReadlineParser } = require("serialport");

const app = express();
app.use(cors());
app.use(express.json());

// ================= STATE =================
let latest = {
  raw: "",
  parsed: {},
  formatted: "",
  lastUpdated: null,
};

let serialStatus = {
  enabled: true,
  connected: false,
  portPath: process.env.SERIAL_PORT || "COM10",
  baudRate: Number(process.env.SERIAL_BAUD || 115200),
  lastError: null,
  lastDataAt: null,
};

let port = null;
let parser = null;
let reconnectTimer = null;

// 🔹 TEMP DATA MODE
let tempMode = false;
let tempInterval = null;

// ================= PARSER =================
function parseSerialLine(line) {
  const raw = String(line ?? "").trim();
  if (!raw) return null;

  // JSON support
  if (raw.startsWith("{") && raw.endsWith("}")) {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  // key:value support
  const out = {};
  const regex = /([a-zA-Z_]+)\s*[:=]\s*(-?\d+(\.\d+)?)/g;
  let match;

  while ((match = regex.exec(raw)) !== null) {
    const key = match[1].toLowerCase();
    const value = Number(match[2]);
    out[key] = value;
  }

  if (Object.keys(out).length === 0) return null;

  return {
    turbidity: out.turbidity ?? null,
    flow: out.flow ?? out.flowrate ?? null,
    tdsIn: out.tdsin ?? out.tds ?? null,
    tdsOut: out.tdsout ?? null,
    tankLevel: out.tanklevel ?? null,
  };
}

// ================= FORMAT =================
function formatData(data) {
  if (!data) return "";

  return [
    data.turbidity != null ? `Turbidity: ${data.turbidity}` : null,
    data.flow != null ? `Flow Rate: ${data.flow}` : null,
    data.tdsIn != null ? `TDS In: ${data.tdsIn}` : null,
    data.tdsOut != null ? `TDS Out: ${data.tdsOut}` : null,
    data.tankLevel != null ? `Tank Level: ${data.tankLevel}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

// ================= TEMP DATA GENERATOR =================
function generateTempData() {
  return {
    turbidity: Number((Math.random() * 50).toFixed(2)),
    flow: Number((Math.random() * 3).toFixed(2)),
    tdsIn: Math.floor(300 + Math.random() * 300),
    tdsOut: Math.floor(20 + Math.random() * 50),
    tankLevel: Number((Math.random() * 5).toFixed(2)),
  };
}

function startTempMode() {
  if (tempMode) return;

  console.log("⚠️ No incoming data → Starting TEMP DATA mode");

  tempMode = true;

  tempInterval = setInterval(() => {
    const temp = generateTempData();

    latest.raw = JSON.stringify(temp);
    latest.parsed = temp;
    latest.formatted = formatData(temp);
    latest.lastUpdated = new Date().toISOString();

    console.log("----------------------");
    console.log(`Turbidity.value: ${temp.turbidity}`);
    console.log(`TDS.value: ${temp.tdsOut}`);
    console.log(`FlowRate.value: ${temp.flow}`);
    console.log("----------------------\n");
  }, 1000);
}

function stopTempMode() {
  if (!tempMode) return;

  console.log("✅ Real serial data detected → Stopping TEMP DATA mode");

  clearInterval(tempInterval);
  tempInterval = null;
  tempMode = false;
}

// ================= SERIAL =================
function startSerial() {
  if (!serialStatus.enabled) return;

  try {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    port = new SerialPort({
      path: serialStatus.portPath,
      baudRate: serialStatus.baudRate,
      autoOpen: true,
    });

    port.on("open", () => {
      serialStatus.connected = true;
      console.log(`✅ Serial connected: ${serialStatus.portPath}`);
    });

    port.on("error", (err) => {
      serialStatus.connected = false;
      serialStatus.lastError = err.message;
      console.error("❌ Serial error:", err.message);
      scheduleReconnect();
    });

    parser = port.pipe(new ReadlineParser({ delimiter: "\n" }));

    parser.on("data", (line) => {
      console.log("📩 Raw Serial:", line);

      const parsed = parseSerialLine(line);
      if (!parsed) return;

      // stop temp mode when real data comes
      stopTempMode();

      latest.raw = line.trim();
      latest.parsed = parsed;
      latest.formatted = formatData(parsed);
      latest.lastUpdated = new Date().toISOString();
      serialStatus.lastDataAt = latest.lastUpdated;

      // 🔥 VALUE LOGS
      console.log("------ LIVE SENSOR VALUES ------");

      if (parsed.turbidity != null) {
        console.log(`Turbidity.value: ${parsed.turbidity}`);
      }

      if (parsed.tdsIn != null) {
        console.log(`TDS.value: ${parsed.tdsIn}`);
      }

      if (parsed.flow != null) {
        console.log(`FlowRate.value: ${parsed.flow}`);
      }

      console.log("--------------------------------\n");
    });
  } catch (err) {
    serialStatus.connected = false;
    serialStatus.lastError = err.message;
    console.error("❌ Init failed:", err.message);
    scheduleReconnect();
  }
}

function scheduleReconnect() {
  if (reconnectTimer) return;

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    console.log("🔁 Reconnecting...");
    startSerial();
  }, 2000);
}

startSerial();

// ================= TEMP MODE WATCHER =================
setInterval(() => {
  const now = Date.now();
  const last = latest.lastUpdated ? new Date(latest.lastUpdated).getTime() : 0;

  if (!last || now - last > 3000) {
    startTempMode();
  }
}, 2000);

// ================= ROUTES =================

app.get("/", (req, res) => {
  res.json({
    message: "Server running",
    data: latest.parsed,
    display: latest.formatted,
  });
});

app.get("/serial", (req, res) => {
  res.json({
    success: true,
    raw: latest.raw,
    data: latest.parsed,
    display: latest.formatted,
    lastUpdated: latest.lastUpdated,
    serial: serialStatus,
    mode: tempMode ? "temporary" : "live",
  });
});

app.get("/health", (req, res) => {
  res.json({
    ok: true,
    serial: serialStatus,
  });
});

app.get("/ports", async (req, res) => {
  try {
    const ports = await SerialPort.list();
    res.json({ ports });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ================= START =================
app.listen(5000, () => {
  console.log("🚀 Server running on http://localhost:5000");
});