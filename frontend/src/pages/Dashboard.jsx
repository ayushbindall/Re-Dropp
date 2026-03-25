import React, { useEffect, useMemo, useState } from "react";
import { Droplets, Activity, BarChart3, Settings } from "lucide-react";
import StatCard from "../components/dashboard/Statcard";
import WaterGauge from "../components/dashboard/Watergauge";
import TDSDisplay from "../components/dashboard/Tdsdisplay";
import TrendChart from "../components/dashboard/Trendchart";

export default function Dashboard() {
  const [serial, setSerial] = useState(null);
  const [parsed, setParsed] = useState(null);

  useEffect(() => {
    let alive = true;
    let t = null;

    async function poll() {
      try {
        const res = await fetch("http://localhost:5000/serial");
        const json = await res.json();
        if (!alive) return;
        setSerial(json?.serial ?? null);
        setParsed(json?.parsed ?? null);
      } catch {
        if (!alive) return;
        setSerial(null);
        setParsed(null);
      } finally {
        if (!alive) return;
        t = setTimeout(poll, 800);
      }
    }

    poll();
    return () => {
      alive = false;
      if (t) clearTimeout(t);
    };
  }, []);

  const flowLpm = useMemo(() => {
    if (!parsed) return null;
    return parsed.flow ?? parsed.flowrate ?? parsed.flow_lpm ?? null;
  }, [parsed]);

  const turbidityNtu = useMemo(() => {
    if (!parsed) return null;
    return parsed.turbidity ?? parsed.ntu ?? null;
  }, [parsed]);

  const tdsIn = useMemo(() => {
    if (!parsed) return null;
    return parsed.tdsin ?? parsed.tds_in ?? parsed.tds ?? null;
  }, [parsed]);

  const tdsOut = useMemo(() => {
    if (!parsed) return null;
    return parsed.tdsout ?? parsed.tds_out ?? null;
  }, [parsed]);

  const tankLevelL = useMemo(() => {
    if (!parsed) return null;
    return parsed.tanklevel ?? parsed.tank_level ?? parsed.level ?? null;
  }, [parsed]);

  return (
    <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-12">
      {/* Hero Section */}
      <div className="mb-12 relative">
        <div className="absolute -inset-4 bg-gradient-to-r from-cyan-500/10 to-indigo-500/10 rounded-3xl blur-2xl"></div>
        <div className="relative">
          <h1 className="text-5xl md:text-6xl font-black mb-4 bg-gradient-to-r from-gray-900 via-cyan-600 to-indigo-600 dark:from-white dark:via-cyan-400 dark:to-indigo-400 bg-clip-text text-transparent">
            Dashboard
          </h1>
          <p className="text-lg font-semibold text-gray-700 dark:text-gray-300">
            Real-time monitoring of your ReDrop RO system
          </p>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <StatCard
          title="Flow Rate"
          value={flowLpm == null ? "—" : String(flowLpm)}
          unit="L/min"
          icon={Droplets}
          trend="up"
          trendValue={serial?.connected ? "Live" : "Offline"}
          color="blue"
          delay={0.1}
        />
        <StatCard
          title="Turbidity"
          value={turbidityNtu == null ? "—" : String(turbidityNtu)}
          unit="NTU"
          icon={Activity}
          trend="up"
          trendValue={serial?.lastDataAt ? "Updated" : "Waiting"}
          color="green"
          delay={0.2}
        />
        <StatCard
          title="TDS Input"
          value={tdsIn == null ? "—" : String(tdsIn)}
          unit="ppm"
          icon={BarChart3}
          trend="up"
          trendValue="Raw"
          color="orange"
          delay={0.3}
        />
        <StatCard
          title="TDS Output"
          value={tdsOut == null ? "—" : String(tdsOut)}
          unit="ppm"
          icon={Settings}
          trend="up"
          trendValue="Filtered"
          color="purple"
          delay={0.4}
        />
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
        <WaterGauge currentLevel={tankLevelL ?? 0} maxLevel={5} />
        <TDSDisplay tdsInput={tdsIn ?? 0} tdsOutput={tdsOut ?? 0} />
      </div>

    </div>
  );
}
