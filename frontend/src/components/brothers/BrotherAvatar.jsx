import { useEffect, useState } from 'react'
import { fetchProtectedImage } from '../../services/api'

function initialsFor(person) {
  return String(person?.preferred_name || person?.full_name || person?.name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toLocaleUpperCase('pt-BR')
}

export function BrotherAvatar({ photoUrl, imageFile, person, className = '' }) {
  const [imageUrl, setImageUrl] = useState('')

  useEffect(() => {
    let active = true
    let objectUrl = ''

    if (imageFile) {
      objectUrl = URL.createObjectURL(imageFile)
      setImageUrl(objectUrl)
    } else if (photoUrl) {
      fetchProtectedImage(photoUrl)
        .then((url) => {
          if (!active) {
            URL.revokeObjectURL(url)
            return
          }
          objectUrl = url
          setImageUrl(url)
        })
        .catch(() => {
          if (active) setImageUrl('')
        })
    } else {
      setImageUrl('')
    }

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [imageFile, photoUrl])

  return (
    <span className={`brother-avatar ${className}`} aria-label={`Foto de ${person?.preferred_name || person?.full_name || person?.name || 'irmão'}`}>
      {imageUrl ? <img src={imageUrl} alt="" /> : initialsFor(person)}
    </span>
  )
}
