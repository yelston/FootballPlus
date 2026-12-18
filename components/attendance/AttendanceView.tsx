'use client'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { CalendarView } from './CalendarView'
import { ListView } from './ListView'
import { AnalyticsView } from './AnalyticsView'

interface Team {
  id: string
  name: string
}

interface Player {
  id: string
  firstName: string
  lastName: string
  teamIds: string[]
}

interface AttendanceViewProps {
  teams: Team[]
  players: Player[]
  canEdit: boolean
  allowedTeamIds: string[] | null
}

export function AttendanceView({ teams, players, canEdit, allowedTeamIds }: AttendanceViewProps) {
  return (
    <Tabs defaultValue="calendar" className="w-full min-w-0 overflow-hidden">
      <TabsList className="grid h-auto w-full min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] overflow-hidden rounded-2xl lg:h-11 lg:rounded-full">
        <TabsTrigger value="calendar" className="min-w-0 truncate px-2 sm:px-3">
          Calendar
        </TabsTrigger>
        <TabsTrigger value="list" className="min-w-0 truncate px-2 sm:px-3">
          List
        </TabsTrigger>
        <TabsTrigger value="analytics" className="min-w-0 truncate px-2 sm:px-3">
          Analytics
        </TabsTrigger>
      </TabsList>
      <TabsContent value="calendar" className="mt-2 lg:mt-6">
        <CalendarView teams={teams} players={players} canEdit={canEdit} allowedTeamIds={allowedTeamIds} />
      </TabsContent>
      <TabsContent value="list" className="mt-2 lg:mt-6">
        <ListView teams={teams} players={players} canEdit={canEdit} allowedTeamIds={allowedTeamIds} />
      </TabsContent>
      <TabsContent value="analytics" className="mt-2 lg:mt-6">
        <AnalyticsView teams={teams} allowedTeamIds={allowedTeamIds} />
      </TabsContent>
    </Tabs>
  )
}
