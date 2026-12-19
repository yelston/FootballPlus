'use client'

import { useState, useRef, useCallback } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ProgramTab } from './ProgramTab'
import { LiteracyTab } from './LiteracyTab'
import { PlayersIndexTab } from './PlayersIndexTab'
import { BoardGrantTab } from './BoardGrantTab'
import { StaffTab } from './StaffTab'
import type { ProgramTabHandle } from './ProgramTab'
import type { TechnicalPlayer, PlayerTeamLink, IndexTeam } from './PlayersIndexTab'
import type { FundingEntryLight, StaffTimesheetRow } from './BoardGrantTab'
import type { StaffWeeklyMetricRow } from './StaffTab'
import type { ComputedActuals, ProgrammeDiagnostics } from '@/lib/reportingComputed'
import type { Database } from '@/types/database'

type ProgrammeMetricRow = Database['public']['Tables']['programme_metrics']['Row']
type PlayerLiteracyRow = Pick<
  Database['public']['Tables']['players']['Row'],
  | 'id'
  | 'firstName'
  | 'lastName'
  | 'preferredName'
  | 'literacyEnrolled'
  | 'literacyReadingBaseline'
  | 'literacyReadingCurrent'
  | 'literacyReadingImprovement'
  | 'literacySessionsAttended'
>
type LiteracySessionRow = Database['public']['Tables']['literacy_sessions']['Row']

interface ReportingViewProps {
  metrics: ProgrammeMetricRow[]
  canEdit: boolean
  players: PlayerLiteracyRow[]
  literacySessions: LiteracySessionRow[]
  computedActuals: ComputedActuals
  programmeDiagnostics: ProgrammeDiagnostics
  teams: IndexTeam[]
  playerTeamLinks: PlayerTeamLink[]
  technicalPlayers: TechnicalPlayer[]
  fundingEntries: FundingEntryLight[]
  staffTimesheetRows: StaffTimesheetRow[]
  staffOpsRows: StaffWeeklyMetricRow[]
}

export function ReportingView({ metrics, canEdit, players, literacySessions, computedActuals, programmeDiagnostics, teams, playerTeamLinks, technicalPlayers, fundingEntries, staffTimesheetRows, staffOpsRows }: ReportingViewProps) {
  const [activeTab, setActiveTab] = useState('program')
  const [isDirty, setIsDirty] = useState(false)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const programTabRef = useRef<ProgramTabHandle>(null)

  const handleSave = useCallback(async () => {
    setSaveState('saving')
    await programTabRef.current?.save()
    setSaveState('saved')
    setTimeout(() => setSaveState('idle'), 2000)
  }, [])

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full min-w-0 overflow-hidden">
      <div className="mb-3 flex items-end justify-between lg:mb-6">
        <div>
          <h1 className="font-display text-4xl text-fp-ink md:text-[44px]">Reporting</h1>
          <p className="mt-1 text-sm text-fp-ink-2">Quarterly impact summary across all programmes</p>
        </div>
        {canEdit && activeTab === 'program' && (
          <Button
            size="sm"
            className="shrink-0"
            disabled={!isDirty || saveState === 'saving'}
            onClick={handleSave}
          >
            {saveState === 'saving' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            {saveState === 'saved' && <Check className="mr-1.5 h-4 w-4" />}
            {saveState === 'saved' ? 'Saved' : 'Save'}
          </Button>
        )}
      </div>
      <TabsList className="grid h-auto w-full min-w-0 grid-cols-5 overflow-hidden rounded-2xl lg:h-11 lg:rounded-full">
        <TabsTrigger value="program" className="min-w-0 truncate px-2 sm:px-3">
          Program
        </TabsTrigger>
        <TabsTrigger value="players-index" className="min-w-0 truncate px-2 sm:px-3">
          Players Index
        </TabsTrigger>
        <TabsTrigger value="staff" className="min-w-0 truncate px-2 sm:px-3">
          Staff
        </TabsTrigger>
        <TabsTrigger value="board-grant" className="min-w-0 truncate px-2 sm:px-3">
          Board &amp; Grant
        </TabsTrigger>
        <TabsTrigger value="literacy" className="min-w-0 truncate px-2 sm:px-3">
          Literacy
        </TabsTrigger>
      </TabsList>

      <TabsContent value="program" className="mt-2 lg:mt-6">
        <ProgramTab
          ref={programTabRef}
          metrics={metrics}
          canEdit={canEdit}
          onDirtyChange={setIsDirty}
          computedActuals={computedActuals}
          programmeDiagnostics={programmeDiagnostics}
        />
      </TabsContent>

      <TabsContent value="players-index" className="mt-2 lg:mt-6">
        <PlayersIndexTab players={technicalPlayers} playerTeamLinks={playerTeamLinks} teams={teams} />
      </TabsContent>

      <TabsContent value="staff" className="mt-2 lg:mt-6">
        <StaffTab initialRows={staffOpsRows} canEdit={canEdit} />
      </TabsContent>

      <TabsContent value="board-grant" className="mt-2 lg:mt-6">
        <BoardGrantTab
          fundingEntries={fundingEntries}
          staffTimesheetRows={staffTimesheetRows}
          computedActuals={computedActuals}
          metrics={metrics}
        />
      </TabsContent>

      <TabsContent value="literacy" className="mt-2 lg:mt-6">
        <LiteracyTab players={players} sessions={literacySessions} />
      </TabsContent>
    </Tabs>
  )
}
