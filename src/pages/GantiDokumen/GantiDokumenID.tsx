import { useParams } from 'react-router-dom'

export default function GantiDokumenIDPage() {
  const params = useParams()
  return (
    <div>
      <h1>Ganti Dokumen Content</h1>
      <div id="ganti-param">
        <p>Param:</p>
        <p>{JSON.stringify(params)}</p>
        <p>{params.GantiDokumenID}</p>
        <br />
      </div>
    </div>
  )
}
