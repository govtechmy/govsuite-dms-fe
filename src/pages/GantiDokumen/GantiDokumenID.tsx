import { getRecordInfo } from '@/services/getRecordInfo.svc'
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'

export default function GantiDokumenIDPage() {
  const params = useParams()
  const documentID = params.GantiDokumenID
  const [documentData, setDocumentData] = useState<unknown>(null)

  useEffect(() => {
    const loadDocument = async () => {
      if (!documentID) return

      const result = await getRecordInfo(documentID)
      setDocumentData(result.data)
    }

    loadDocument()
  }, [documentID])

  return (
    <div>
      <h1>Ganti Dokumen Content</h1>
      <div id="ganti-param">
        <p>Param:</p>
        <p>{JSON.stringify(params)}</p>
        <p>{documentID}</p>
        <br />
      </div>
      <div id="ganti-data">
        <p>Data:</p>
        <p>{JSON.stringify(documentData)}</p>
      </div>
    </div>
  )
}
