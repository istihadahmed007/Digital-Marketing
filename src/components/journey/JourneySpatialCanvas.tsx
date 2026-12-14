'use client';

import React, { useState } from 'react';
import { JourneyActivity, JourneyStage } from '@/lib/types/journey';
import {
  Compass,
  Sparkles,
  ArrowRight,
  TrendingUp,
  Layers,
  ChevronRight,
  Video,
  Mail,
  Globe,
  FileText,
  DollarSign,
  Maximize2,
  Sliders,
} from 'lucide-react';

interface JourneySpatialCanvasProps {
  activities: JourneyActivity[];
  onSelectActivity: (activity: JourneyActivity) => void;
  selectedActivityId?: string;
}

export function JourneySpatialCanvas({
  activities,
  onSelectActivity,
  selectedActivityId,
}: JourneySpatialCanvasProps) {
  const [spatialMode, setSpatialMode] = useState<'3d_spatial' | 'funnel_grid'>('3d_spatial');
  const [tiltAngle, setTiltAngle] = useState({ x: 8, y: -4 });

  const stages: { stage: JourneyStage; label: string; sub: string; color: string; border: string }[] = [
    {
      stage: 'discover',
      label: '1. Discover Stage',
      sub: 'Top-of-funnel reach, SEO search queries, and viral video clips',
      color: 'from-[#F7F9F8]0/10 to-[#1C3D2D]',
      border: 'border-[#E5EAE7] dark:border-white/15',
    },
    {
      stage: 'consider',
      label: '2. Consider Stage',
      sub: 'Mid-funnel nurture, email broadcasts, and inbound inquiries',
      color: 'from-[#9AE635]/20 to-[#142E22]/10',
      border: 'border-[#E5EAE7] dark:border-white/15',
    },
    {
      stage: 'convert',
      label: '3. Convert Stage',
      sub: 'Bottom-of-funnel closed sales, opportunities, and customers',
      color: 'from-emerald-500/10 to-teal-500/5',
      border: 'border-emerald-300/60 dark:border-emerald-800',
    },
  ];

  const getChannelIcon = (channel: string) => {
    switch (channel) {
      case 'video':
        return <Video className="w-3.5 h-3.5 text-[#142E22] dark:text-[#9AE635]" />;
      case 'email':
        return <Mail className="w-3.5 h-3.5 text-[#2E5A14] dark:text-[#9AE635]" />;
      case 'seo':
        return <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />;
      case 'forms':
        return <FileText className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />;
      case 'crm':
        return <DollarSign className="w-3.5 h-3.5 text-[#2E5A14] dark:text-[#9AE635]" />;
      default:
        return <Sparkles className="w-3.5 h-3.5 text-[#4A5951]" />;
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (spatialMode !== '3d_spatial') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width - 0.5) * 16;
    const y = ((e.clientY - rect.top) / rect.height - 0.5) * -16;
    setTiltAngle({ x: Math.round(y), y: Math.round(x) });
  };

  const handleMouseLeave = () => {
    setTiltAngle({ x: 8, y: -4 });
  };

  return (
    <div className="space-y-4">
      {/* View Switcher Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#142E22]" />
            <span>Interactive Journey Canvas</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Hover over planes to explore depth and click any node to inspect real outcomes.
          </p>
        </div>

        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#EBF7D8] dark:bg-slate-900 border border-[#E5EAE7] dark:border-white/15 self-start sm:self-auto">
          <button
            onClick={() => setSpatialMode('3d_spatial')}
            className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              spatialMode === '3d_spatial'
                ? 'bg-white dark:bg-slate-800 text-[#2E5A14] dark:text-[#9AE635] shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            Spatial 3D View
          </button>
          <button
            onClick={() => setSpatialMode('funnel_grid')}
            className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              spatialMode === 'funnel_grid'
                ? 'bg-white dark:bg-slate-800 text-[#2E5A14] dark:text-[#9AE635] shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            Stage Flow Grid
          </button>
        </div>
      </div>

      {/* 3D Canvas / Grid Container */}
      <div
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className={`relative overflow-hidden rounded-2xl p-6 md:p-8 border border-[#E5EAE7] dark:border-white/12 bg-white dark:bg-[#16231C] shadow-xs ${
          spatialMode === '3d_spatial' ? 'perspective-container' : ''
        }`}
        style={{ minHeight: '440px' }}
      >
        {/* Soft atmospheric background light */}
        <div className="hidden" aria-hidden="true" />

        <div
          className={`grid grid-cols-1 md:grid-cols-3 gap-6 transition-transform duration-300 ease-out ${
            spatialMode === '3d_spatial' ? 'preserve-3d' : ''
          }`}
          style={
            spatialMode === '3d_spatial'
              ? {
                  transform: `rotateX(${tiltAngle.x}deg) rotateY(${tiltAngle.y}deg)`,
                }
              : undefined
          }
        >
          {stages.map((stg, idx) => {
            const stageActivities = activities.filter((a) => a.stage === stg.stage);

            return (
              <div
                key={stg.stage}
                className={`glass-panel rounded-2xl p-4 md:p-5 border ${stg.border} flex flex-col justify-between shadow-xs transition-all relative group ${
                  spatialMode === '3d_spatial' ? 'hover:-translate-y-1 hover:shadow-lg' : ''
                }`}
                style={
                  spatialMode === '3d_spatial'
                    ? {
                        transform: `translateZ(${idx * 16}px)`,
                      }
                    : undefined
                }
              >
                {/* Stage Header */}
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-[#E5EAE7] dark:border-white/15">
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                        {stg.label}
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                        {stg.sub}
                      </p>
                    </div>
                    <span className="glass-pill px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0">
                      {stageActivities.length} actions
                    </span>
                  </div>

                  {/* Stage Activity Cards */}
                  <div className="mt-4 space-y-2.5">
                    {stageActivities.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500 border border-dashed border-[#E5EAE7] dark:border-white/15 rounded-xl p-4">
                        No activities in this stage yet. Create an asset to see it flow through your journey.
                      </div>
                    ) : (
                      stageActivities.map((act) => {
                        const isSelected = selectedActivityId === act.id;
                        return (
                          <div
                            key={act.id}
                            onClick={() => onSelectActivity(act)}
                            className={`p-3 rounded-xl border transition-all cursor-pointer relative ${
                              isSelected
                                ? 'bg-white dark:bg-slate-800 border-[#142E22]/30 dark:border-[#142E22]/30 shadow-md ring-2 ring-[#142E22]/15'
                                : 'bg-white/80 dark:bg-slate-900/70 border-[#E5EAE7] dark:border-white/15 hover:bg-white hover:border-[#B8C7BE] dark:hover:border-[#142E22]/30 shadow-xs'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {getChannelIcon(act.channel)}
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {act.title}
                                </span>
                              </div>
                              <span className="text-[10px] text-slate-600 dark:text-slate-400 shrink-0 font-medium">
                                {act.displayDate}
                              </span>
                            </div>

                            <div className="mt-2 pt-2 border-t border-[#E5EAE7] dark:border-white/15 flex items-center justify-between text-[11px]">
                              <span className="text-slate-500 font-medium capitalize">
                                {act.statusLabel}
                              </span>
                              <span className="font-bold text-[#2E5A14] dark:text-[#9AE635]">
                                {act.outcome.primaryValue}
                              </span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Stage Progression Arrow */}
                {idx < 2 && (
                  <div className="hidden md:flex absolute -right-4 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-white dark:bg-slate-800 border border-[#E5EAE7] dark:border-white/15 items-center justify-center text-[#2E5A14] dark:text-[#9AE635] shadow-sm pointer-events-none">
                    <ChevronRight className="w-4 h-4" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
