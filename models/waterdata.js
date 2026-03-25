const mongoose = require("mongoose");

const waterSchema = new mongoose.Schema({
  avgTurbidity: Number,
  avgFlow: Number,
  avgTds: Number,
  minTds: Number,
  maxTds: Number,
  createdAt: {
    type: Date,
    default: Date.now
  }
});

module.exports = mongoose.model("WaterData", waterSchema);