const areaDefinitions = [
  { key: 'overview', label: 'Visão geral', sections: ['overview'] },
  { key: 'people', label: 'Irmãos', sections: ['people'] },
  { key: 'organization', label: 'Organização', sections: ['ministries', 'groups', 'org'] },
  { key: 'pastoral', label: 'Pastoreio', sections: ['sheep', 'appointments'] },
  { key: 'agenda', label: 'Agenda', sections: ['calendar'] },
  { key: 'import', label: 'Importação', sections: ['import', 'users'] }
]

export function ModuleNavigation({ sections, activeSection, onSelect }) {
  const availableKeys = new Set(sections.map(([key]) => key))
  const areas = areaDefinitions
    .map((area) => ({ ...area, visibleSections: area.sections.filter((key) => availableKeys.has(key)) }))
    .filter((area) => area.visibleSections.length)
  const activeArea = areas.find((area) => area.visibleSections.includes(activeSection))
  const subSections = activeArea?.visibleSections.filter((key) => key !== activeArea.key) || []
  const labels = new Map(sections.map(([key, label]) => [key, label]))

  function chooseArea(area) {
    onSelect(area.visibleSections.includes(activeSection) ? activeSection : area.visibleSections[0])
  }

  return (
    <nav className="grid min-w-0 gap-1" aria-label="Áreas da Gestão de Irmãos">
      <div className="brothers-mobile-tabs scrollbar-hidden flex min-w-0 max-w-full flex-nowrap gap-5 overflow-x-auto border-b border-line/80 dark:border-shalom-gold/10" role="tablist" aria-label="Áreas principais">
        {areas.map((area) => (
          <button
            key={area.key}
            type="button"
            role="tab"
            aria-selected={activeArea?.key === area.key}
            className={`section-text-tab shrink-0 ${activeArea?.key === area.key ? 'section-text-tab-active' : ''}`}
            onClick={() => chooseArea(area)}
          >
            {area.label}
          </button>
        ))}
      </div>
      {subSections.length > 0 && (
        <div className="scrollbar-hidden flex min-w-0 max-w-full flex-nowrap gap-4 overflow-x-auto border-b border-line/60 dark:border-shalom-gold/10" role="tablist" aria-label={`Seções de ${activeArea.label}`}>
          {subSections.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeSection === key}
              className={`section-text-tab shrink-0 text-sm ${activeSection === key ? 'section-text-tab-active' : ''}`}
              onClick={() => onSelect(key)}
            >
              {labels.get(key)}
            </button>
          ))}
        </div>
      )}
    </nav>
  )
}
