import { getParentMode } from '@/lib/family'
import { ParentMode } from '@/components/family/ParentMode'

export default async function ParentModePage({ searchParams }: { searchParams: { next?: string; reset?: string } }) {
  const status = await getParentMode()
  const next = searchParams.next && searchParams.next.startsWith('/') && !searchParams.next.startsWith('//') ? searchParams.next : null
  return <ParentMode initial={status} next={next} reset={searchParams.reset === '1'} />
}
