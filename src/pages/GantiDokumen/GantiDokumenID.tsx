import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { getRecordInfo } from '@/services/getRecordInfo.svc'
import { Callout, CalloutContent, CalloutTitle } from '@govtechmy/myds-react/callout'
import GantiDokumenForm, {
  type GantiDokumenData,
} from '@/components/page/GantiDokumen/GantiDokumenForm'
import RightSidePageLayoutWrapper from '@/components/layout/RightSidePageLayout'
import PratontonRekod from '@/components/page/MuatNaik/PratontonRekod'
import {
  getDropdownUnits,
  getAccessLevels,
  getProfileDocumentsByUnit,
  type DropdownUnit,
  type AccessLevel,
  type ProfileDocument,
} from '@/services/dropdown.svc'
import { getProfileDocumentConfig, type MetadataField } from '@/services/upload.svc'
import { parseDateValue } from '@/utils/formatDate'

export default function GantiDokumenIDPage() {
  const params = useParams()
  const documentID = params.GantiDokumenID
  const [documentData, setDocumentData] = useState<GantiDokumenData | null>(null)
  const [recordError, setRecordError] = useState<string | null>(null)
  // Metadata
  const [metaDataRequired, setMetaDataRequired] = useState<MetadataField[]>([])
  const [metaDataAdditional, setMetaDataAdditional] = useState<MetadataField[]>([])
  // Dropdown
  const [dropdownUnit, setDropdownUnit] = useState<DropdownUnit[]>([])
  const [profileDocument, setProfileDocument] = useState<ProfileDocument[]>([])
  const [accessLevel, setAccessLevel] = useState<AccessLevel[]>([])
  // Select Dropdown
  const [selectedUnit, setSelectedUnit] = useState<string>('')
  const [selectedProfileDocument, setSelectedProfileDocument] = useState<string>('')
  const [selectedAccessLevel, setSelectedAccessLevel] = useState<string>('')
  // Form Input
  const [selectedRecordDate, setSelectedRecordDate] = useState<Date | undefined>(undefined)
  const [version, setVersion] = useState<string>('')
  const [retentionPeriod, setRetentionPeriod] = useState<string>('')
  const [ringkasan, setRingkasan] = useState<string>('')

  // Dropdown set
  useEffect(() => {
    const fetchDropdownUnits = async () => {
      try {
        const data = await getDropdownUnits()
        setDropdownUnit(data)
      } catch (error) {
        console.error('Error fetching dropdown units:', error)
        setDropdownUnit([])
      }
    }

    const fetchAccessLevel = async () => {
      try {
        const data = await getAccessLevels()
        setAccessLevel(data)
      } catch (error) {
        console.error('Error fetching access level:', error)
        setAccessLevel([])
      }
    }

    fetchDropdownUnits()
    fetchAccessLevel()
  }, [])

  // Dropdown Profile Document based on unit selected
  useEffect(() => {
    const fetchProfileDocuments = async () => {
      if (!selectedUnit) return
      try {
        const data = await getProfileDocumentsByUnit(selectedUnit)
        setProfileDocument(data)
      } catch (error) {
        console.error('Error fetching profile document:', error)
        setProfileDocument([])
      }
    }

    fetchProfileDocuments()
  }, [selectedUnit])

  // Fetch Data
  useEffect(() => {
    const loadDocument = async () => {
      setDocumentData(null)
      setRecordError(null)
      if (!documentID) {
        return setRecordError('Tiada Dokumen ID')
      }

      try {
        const result = await getRecordInfo(documentID)
        if (!result.data) {
          return setRecordError('Data tidak ditemui')
        }

        const mappedData: GantiDokumenData = {
          id: result.data.id ?? '',
          unit: result.data.unit ?? '',
          folderId: result.data.folderId ?? '',
          definitionGroupId: result.data.definitionGroupId ?? '',
          recordConfigId: result.data.recordConfigId ?? '',
          recordConfig: result.data.recordConfig ?? '',
          workflowCode: result.data.workflowCode ?? '',
          allowedFormat: result.data.allowedFormat ?? [],
          retentionPeriod: result.data.retentionPeriod ?? '',
          metadataField: result.data.metadataField ?? [],
          metadata: result.data.metadata ?? {},
          title: result.data.title ?? '',
          recordId: result.data.recordId ?? '',
          fileName: result.data.fileName ?? '',
          filePath: result.data.filePath ?? '',
          fileType: result.data.fileType ?? '',
          fileExtension: result.data.fileExtension ?? '',
          fileSize: result.data.fileSize ?? 0,
          recordDescription: result.data.recordDescription ?? '',
          recordDate: result.data.recordDate ?? '',
          unitId: result.data.unitId ?? '',
          year: result.data.year ?? 0,
          accessLevel: result.data.accessLevel ?? '',
          isLatest: result.data.isLatest ?? false,
          status: result.data.status ?? '',
          version: result.data.version ?? '',
          documentProfileCode: result.data.documentProfileCode ?? '',
          documentProfileName: result.data.documentProfileName ?? '',
        }

        // Setter Document
        setSelectedRecordDate(parseDateValue(mappedData?.recordDate.slice(0, 10)))
        setVersion(mappedData.version)
        setRetentionPeriod(mappedData.retentionPeriod)
        setRingkasan(mappedData.recordDescription)
        setDocumentData(mappedData)
      } catch (error) {
        console.error('Error fetching documents:', error)
        setRecordError('Gagal memuatkan maklumat')
      }
    }

    loadDocument()
  }, [documentID])

  // Metadata
  useEffect(() => {
    const matchedProfile = profileDocument.find(
      (item) => item.documentProfile === selectedProfileDocument
    )
    const profileId = matchedProfile?.id

    if (!profileId) {
      setMetaDataRequired([])
      setMetaDataAdditional([])
      return
    }

    const fetchProfilDocumentConfig = async () => {
      try {
        const data = await getProfileDocumentConfig(profileId)
        setMetaDataRequired(data?.requiredMetadata ?? [])
        setMetaDataAdditional(data?.additionalMetadata ?? [])
      } catch (error) {
        console.error('Error fetching profile document config:', error)
        setMetaDataRequired([])
        setMetaDataAdditional([])
      }
    }
    fetchProfilDocumentConfig()
  }, [selectedProfileDocument, profileDocument])

  // Select unit
  useEffect(() => {
    if (!documentData || dropdownUnit.length === 0) return

    setSelectedUnit(documentData.unitId ?? '')
  }, [documentData, dropdownUnit])

  // Select profile document
  useEffect(() => {
    if (!documentData || profileDocument.length === 0) return

    const matchedProfileDocument = profileDocument.find(
      (item) => item.documentProfileCode === documentData.documentProfileCode
    )
    setSelectedProfileDocument(matchedProfileDocument?.documentProfile ?? '')
  }, [documentData, profileDocument])

  // Select Access Level
  useEffect(() => {
    if (!documentData || accessLevel.length === 0) return

    const matchedAccessLevel = accessLevel.find(
      (item) => item.code === documentData.accessLevel?.toUpperCase()
    )
    setSelectedAccessLevel(matchedAccessLevel?.codeName ?? '')
  }, [documentData, accessLevel])

  return (
    <div>
      {/* Test Data */}
      {/* <h1>Ganti Dokumen Content</h1>
      <div id="ganti-param">
        <p>Param:</p>
        <p>{JSON.stringify(params)}</p>
        <p>{documentID}</p>
        <br />
      </div>
      <div id="ganti-data">
        <p>Data:</p>
        <p>{documentData ? JSON.stringify(documentData) : '-'}</p>
      </div> */}

      <div className="grid lg:grid-cols-[7fr_3fr]">
        <RightSidePageLayoutWrapper className="flex flex-col gap-6 w-full lg:shadow-card lg:pr-6">
          {recordError && (
            <Callout variant="danger">
              <CalloutTitle>Ralat Memuatkan Dokumen</CalloutTitle>
              <CalloutContent>{recordError}</CalloutContent>
            </Callout>
          )}
          <GantiDokumenForm
            gantiDokumenData={documentData}
            metaDataRequired={metaDataRequired}
            metaDataAdditional={metaDataAdditional}
            dropdownUnit={dropdownUnit}
            profileDocument={profileDocument}
            accessLevel={accessLevel}
            selectedUnit={selectedUnit}
            setSelectedUnit={setSelectedUnit}
            selectedProfileDocument={selectedProfileDocument}
            setSelectedProfileDocument={setSelectedProfileDocument}
            selectedAccessLevel={selectedAccessLevel}
            setSelectedAccessLevel={setSelectedAccessLevel}
            selectedRecordDate={selectedRecordDate}
            setSelectedRecordDate={setSelectedRecordDate}
            version={version}
            setVersion={setVersion}
            retentionPeriod={retentionPeriod}
            setRetentionPeriod={setRetentionPeriod}
            ringkasan={ringkasan}
            setRingkasan={setRingkasan}
          />
        </RightSidePageLayoutWrapper>
        <RightSidePageLayoutWrapper className="flex flex-col gap-6 w-full lg:pr-3">
          <div className="h-full">
            <PratontonRekod docInfo={null} onSubmit={() => {}} />
          </div>
        </RightSidePageLayoutWrapper>
      </div>
    </div>
  )
}
