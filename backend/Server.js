require("dotenv").config();

const express = require("express");
const cors = require("cors");
const { SerialPort, ReadlineParser } = require("serialport");

const connectDB = require("./config/database");
const Data = require("./models/waterdata");

const app = express();
app.use(cors());
app.use(express.json());

// ================= CONNECT DB =================
connectDB();

// ================= STATE =================
let latest = {
  raw: "",
  parsed: {},
  formatted: "",
  lastUpdated: null,
};

let buffer = []; // store readings temporarily

let serialStatus = {
  enabled: true,
  connected: false,
  portPath: process.env.SERIAL_PORT,
  baudRate: Number(process.env.SERIAL_BAUD),
};

let port, parser;

// ================= TEMP MODE =================
let tempMode = false;
let tempInterval = null;

// ================= PARSER =================
function parseSerialLine(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

// ================= FORMAT =================
function formatData(data) {
  if (!data) return "";

  return [
    data.turbidity != null ? `Turbidity: ${data.turbidity}` : null,
    data.flow != null ? `Flow Rate: ${data.flow}` : null,
    data.tdsIn != null ? `TDS In: ${data.tdsIn}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

// ================= TEMP DATA =================
function generateTempData() {
  return {
    turbidity: Number((Math.random() * 50).toFixed(2)),
    flow: Number((Math.random() * 3).toFixed(2)),
    tdsIn: Math.floor(300 + Math.random() * 300),
  };
}

function startTempMode() {
  if (tempMode) return;

  console.log("⚠️ Starting TEMP DATA mode");

  tempMode = true;

  tempInterval = setInterval(() => {
    const temp = generateTempData();

    latest.raw = JSON.stringify(temp);
    latest.parsed = temp;
    latest.formatted = formatData(temp);
    latest.lastUpdated = new Date().toISOString();

    buffer.push(temp);

    console.log("----- TEMP DATA -----");
    console.log(`Turbidity.value: ${temp.turbidity}`);
    console.log(`TDS.value: ${temp.tdsIn}`);
    console.log(`FlowRate.value: ${temp.flow}`);
    console.log("----------------------\n");
  }, 1000);
}

function stopTempMode() {
  if (!tempMode) return;

  console.log("✅ Switching to LIVE DATA");

  clearInterval(tempInterval);
  tempInterval = null;
  tempMode = false;
}

// ================= SERIAL =================
function startSerial() {
  port = new SerialPort({
    path: serialStatus.portPath,
    baudRate: serialStatus.baudRate,
  });

  parser = port.pipe(new ReadlineParser({ delimiter: "\n" }));

  parser.on("data", (line) => {
    console.log("📩 Raw:", line);

    const parsed = parseSerialLine(line);
    if (!parsed) return;

    stopTempMode();

    latest.raw = line.trim();
    latest.parsed = parsed;
    latest.formatted = formatData(parsed);
    latest.lastUpdated = new Date().toISOString();

    buffer.push(parsed);

    console.log("------ LIVE DATA ------");
    console.log(`Turbidity.value: ${parsed.turbidity}`);
    console.log(`TDS.value: ${parsed.tdsIn}`);
    console.log(`FlowRate.value: ${parsed.flow}`);
    console.log("-----------------------\n");
  });

  port.on("open", () => {
    serialStatus.connected = true;
    console.log("✅ Serial connected");
  });

  port.on("error", (err) => {
    serialStatus.connected = false;
    console.log("❌ Serial error:", err.message);
  });
}

startSerial();

// ================= TEMP WATCHER =================
setInterval(() => {
  const now = Date.now();
  const last = latest.lastUpdated ? new Date(latest.lastUpdated).getTime() : 0;

  if (!last || now - last > 3000) {
    startTempMode();
  }
}, 2000);

// ================= DB AGGREGATION =================
function aggregateAndStore() {
  if (buffer.length === 0) return;

  const avg = arr => arr.reduce((a, b) => a + b, 0) / arr.length;

  const turbidityArr = buffer.map(d => d.turbidity || 0);
  const flowArr = buffer.map(d => d.flow || 0);
  const tdsArr = buffer.map(d => d.tdsIn || 0);

  const doc = new Data({
    avgTurbidity: avg(turbidityArr),
    avgFlow: avg(flowArr),
    avgTds: avg(tdsArr),
    minTds: Math.min(...tdsArr),
    maxTds: Math.max(...tdsArr),
  });

  doc.save()
    .then(() => console.log("💾 Stored in DB"))
    .catch(err => console.log("DB Error:", err.message));

  buffer = [];
}

// ⏱ Store every 1 hour (change if needed)
setInterval(aggregateAndStore, 3600000);

// ================= ROUTES =================

app.get("/", (req, res) => {
  res.json({
    message: "Server running",
    data: latest.parsed,
    mode: tempMode ? "temporary" : "live",
  });
});

app.get("/serial", (req, res) => {
  res.json({
    data: latest.parsed,
    display: latest.formatted,
    lastUpdated: latest.lastUpdated,
    mode: tempMode ? "temporary" : "live",
  });
});

app.get("/history", async (req, res) => {
  const data = await Data.find().sort({ createdAt: -1 }).limit(50);
  res.json(data);
});

// ================= START =================
app.listen(process.env.PORT, () => {
  console.log(`🚀 Server running on http://localhost:${process.env.PORT}`);
});