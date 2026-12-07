import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { api } from '../services/api'
import { BrothersManager } from './BrothersManager'
import { CommunityCalendar } from './calendar/CommunityCalendar'
import { OrganizationExplorer } from './OrganizationExplorer'
import { PrayerGroupsManager, ServicesManager } from './CommunityAdministration'
import { AppointmentsPanel } from './brothers/AppointmentsPanel'
import { CommunityOverview } from './brothers/CommunityOverview'
import { ModuleNavigation } from './brothers/ModuleNavigation'
import { PastoralOrgChart } from './brothers/PastoralOrgChart'
import { PastoralUsersPanel } from './brothers/PastoralUsersPanel'
import { PastorOverview, SheepOverview, SheepSection } from './brothers/PastorHomeViews'
import { WorkbookImportPanel } from './brothers/WorkbookImportPanel'
import { useBrotherAccess } from './brothers/useBrotherAccess'
import { useBrotherCatalogs } from './brothers/useBrotherCatalogs'

export function PastoralWorkspace({ user }) {
  const location = useLocation()
  const navigate = useNavigate()
  const access = useBrotherAccess(user)
  const catalogs = useBrotherCatalogs(access)
  const [section, setSection] = useState(() => (
    location.pathname.match(/^\/gestao-irmaos\/(\d+|novo)$/) ? 'people' : 'overview'
  ))
  const [tree, setTree] = useState(null)
  const [overview, setOverview] = useState(null)
  const [pastoralHome, setPastoralHome] = useState(null)
  const [sheepProfile, setSheepProfile] = useState(null)
  const [self, setSelf] = useState(null)
  const [users, setUsers] = useState([])
  const [sheep, setSheep] = useState([])
  const [appointments, setAppointments] = useState([])
  const [scheduleSeed, setScheduleSeed] = useState(null)
  const [temporaryPassword, setTemporaryPassword] = useState('')
  const [message, setMessage] = useState('')
  const sectionNavRef = useRef(null)

  const {
    canRead,
    canCreate,
    canManageCalendar,
    canManageGroups,
    canCreateFollowups,
    canManageUsers,
    canImportWorkbook,
    canReadGroups,
    canReadServices,
    canCalendar,
    canStructure,
    canReadPastoralTree,
    canSelfAccess,
    canReadAppointments,
    canCreateAppointments,
    canUpdateAppointments
  } = access

  const { people, groups, ministries, error: catalogsError, reload: reloadCatalogs } = catalogs
  const isPastor = pastoralHome?.role === 'pastor'

  const sections = [
    ['overview', isPastor ? 'Início' : 'Visão geral', true],
    ['sheep', 'Minhas ovelhas', isPastor],
    ['people', 'Irmãos', canRead || canCreate],
    ['ministries', 'Serviços', canReadServices],
    ['groups', 'Grupos', canReadGroups],
    ['org', 'Organograma', canStructure],
    ['calendar', isPastor ? 'Agenda' : 'Calendário', canCalendar],
    ['appointments', 'Acompanhamentos', canReadAppointments || canCreateAppointments || canUpdateAppointments],
    ['users', 'Acessos', canManageUsers],
    ['import', 'Importar planilha', canImportWorkbook]
  ].filter(([, , visible]) => visible)

  function openCalendarFromOverview() {
    setSection('calendar')
    requestAnimationFrame(() => {
      const nav = sectionNavRef.current
      nav?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      requestAnimationFrame(() => (
        nav?.querySelector('.brothers-mobile-tabs [aria-selected="true"]')
          ?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
      ))
    })
  }

  useEffect(() => {
    if (location.pathname.match(/^\/gestao-irmaos\/(\d+|novo)$/)) setSection('people')
  }, [location.pathname])

  useEffect(() => {
    if (section !== 'people' && location.pathname === '/gestao-irmaos/novo') {
      navigate('/gestao-irmaos', { replace: true })
    }
  }, [section, location.pathname, navigate])

  useEffect(() => {
    if (catalogsError) setMessage(catalogsError)
  }, [catalogsError])

  const reloadTree = useCallback(async () => {
    try {
      setTree(await api.pastoralOrgchart())
    } catch (error) {
      setMessage(error.message)
    }
  }, [])

  useEffect(() => {
    if (canReadPastoralTree) reloadTree()
    if (canSelfAccess) api.pastoralMe().then(setSelf).catch(() => {})
  }, [reloadTree, canReadPastoralTree, canSelfAccess, user])

  useEffect(() => {
    api.pastoralOverview().then(setOverview).catch((error) => setMessage(error.message))
    api.pastoralHome().then(setPastoralHome).catch(() => {})
  }, [user])

  useEffect(() => {
    if (canCreateFollowups) {
      api.pastoralSheep().then((items) => setSheep(Array.isArray(items) ? items : [])).catch((error) => setMessage(error.message))
    }
  }, [user, canCreateFollowups])

  useEffect(() => {
    if (canReadAppointments && section === 'appointments') {
      api.pastoralAppointments().then(setAppointments).catch((error) => setMessage(error.message))
    }
  }, [section, user.id, canReadAppointments])

  useEffect(() => {
    if (canManageUsers && section === 'users') {
      api.pastoralUsers().then((items) => setUsers(Array.isArray(items) ? items : [])).catch((error) => setMessage(error.message))
    }
  }, [section, user, canManageUsers])

  async function openSheep(id) {
    try {
      setSheepProfile(await api.pastoralSheepProfile(id))
    } catch (error) {
      setMessage(error.message)
    }
  }

  function scheduleSheepFollowup(person) {
    setScheduleSeed({ brother_id: person.id, at: Date.now() })
    setSection('appointments')
  }

  return (
    <div className="brothers-workspace mx-auto grid w-full min-w-0 max-w-6xl gap-4 pb-6">
      <header>
        <h1 className="font-display text-2xl font-semibold">Gestão de Irmãos</h1>
      </header>

      <div ref={sectionNavRef} className="min-w-0 max-w-full scroll-mt-4">
        <ModuleNavigation sections={sections} activeSection={section} onSelect={setSection} />
      </div>

      {message && (
        <p role="status" className="border-l-2 border-shalom-orange px-3 py-2 text-sm">
          {message}
          {temporaryPassword && <strong className="ml-2 select-all">Senha temporária: {temporaryPassword}</strong>}
        </p>
      )}

      {section === 'overview' && pastoralHome?.role === 'pastor' && (
        <PastorOverview
          pastoralHome={pastoralHome}
          sheepProfile={sheepProfile}
          onOpenSheep={openSheep}
          onSchedule={scheduleSheepFollowup}
          onOpenSection={setSection}
        />
      )}

      {section === 'overview' && pastoralHome?.role === 'sheep' && (
        <SheepOverview pastoralHome={pastoralHome} self={self} />
      )}

      {section === 'overview' && (!pastoralHome?.role || pastoralHome.role === 'coordinator') && (
        <CommunityOverview overview={overview} setSection={setSection} onOpenCalendar={openCalendarFromOverview} />
      )}

      {section === 'sheep' && isPastor && (
        <SheepSection
          pastoralHome={pastoralHome}
          sheepProfile={sheepProfile}
          onOpenSheep={openSheep}
          onSchedule={scheduleSheepFollowup}
        />
      )}

      {section === 'people' && (
        <BrothersManager
          key="people"
          user={user}
          catalogs={{ people, groups, ministries }}
          onCatalogsReload={reloadCatalogs}
        />
      )}

      {section === 'import' && canImportWorkbook && (
        <WorkbookImportPanel
          onImported={async () => {
            await reloadCatalogs()
          }}
          onMessage={setMessage}
        />
      )}

      {section === 'ministries' && <ServicesManager user={user} people={people} />}

      {section === 'groups' && <PrayerGroupsManager user={user} people={people} />}

      {section === 'org' && (
        <OrganizationExplorer
          user={user}
          people={people}
          pastoralManager={(
            <details className="border-t border-line pt-3 dark:border-shalom-gold/10">
              <summary className="min-h-10 cursor-pointer font-semibold">Gerenciar relações pastorais</summary>
              <div className="pt-3">
                <PastoralOrgChart tree={tree} people={people} user={user} refresh={reloadTree} />
              </div>
            </details>
          )}
        />
      )}

      {section === 'calendar' && (
        <CommunityCalendar
          user={user}
          groups={groups}
          ministries={ministries}
          people={people}
          canManage={canManageCalendar}
          groupManage={canManageGroups}
          canCreatePersonal={canCreateFollowups}
        />
      )}

      {section === 'appointments' && (
        <AppointmentsPanel
          sheep={sheep}
          appointments={appointments}
          canRead={canReadAppointments}
          canCreate={canCreateAppointments}
          canUpdate={canUpdateAppointments}
          onAppointmentsChange={setAppointments}
          onMessage={setMessage}
          scheduleSeed={scheduleSeed}
        />
      )}

      {section === 'users' && canManageUsers && (
        <PastoralUsersPanel
          people={people}
          users={users}
          onUsersChange={setUsers}
          onMessage={setMessage}
          onTemporaryPassword={setTemporaryPassword}
        />
      )}
    </div>
  )
}
