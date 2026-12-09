import { useEffect, useMemo } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button } from '@govtechmy/myds-react/button'
import { ReloadIcon } from '@govtechmy/myds-react/icon'
import { Input } from '@govtechmy/myds-react/input'
import { TextArea } from '@govtechmy/myds-react/textarea'
import { Tooltip, TooltipTrigger, TooltipContent } from '@govtechmy/myds-react/tooltip'
import MainHeading from '@/components/layout/MainHeading'
import SelectDropdownUnit from '@/components/page/MuatNaik/SelectDropdownUnit'
import DropdownWithSearch from '@/components/shared/DropdownWithSearch'
import SelectDropdownMyds from '@/components/shared/SelectDropdownMyds'
import UploadDocument from '@/components/shared/UploadDocument'
import type { AccessLevel, DropdownUnit, ProfileDocument } from '@/services/dropdown.svc'
import type { MetadataField } from '@/services/upload.svc'
import {
  createUploadFormSchema,
  buildMetadataDefaultValues,
  type UploadFormValues,
} from '@/schemas/uploadFormSchema'
import { formatDateValue, formatISODateString } from '@/utils/formatDate'
import convertPathFormat from '@/utils/convertPathFormat'

export interface GantiDokumenData {
  id: string
  unit: string
  folderId: string
  definitionGroupId: string
  recordConfigId: string
  recordConfig: string
  workflowCode: string
  allowedFormat: string[]
  retentionPeriod: string
  metadataField: string[]
  metadata: Record<string, string>
  title: string
  recordId: string
  fileName: string
  filePath: string
  fileType: string
  fileExtension: string
  fileSize: number
  recordDescription: string
  recordDate: string
  unitId: string
  year: number
  accessLevel: string
  isLatest: boolean
  status: string
  version: string
  documentProfileCode: string
  documentProfileName: string
}

interface GantiDokumenFormProps {
  gantiDokumenData: GantiDokumenData | null
  metaDataRequired: MetadataField[]
  metaDataAdditional: MetadataField[]
  dropdownUnit: DropdownUnit[]
  profileDocument: ProfileDocument[]
  accessLevel: AccessLevel[]
  selectedUnit: string
  setSelectedUnit: (value: string) => void
  selectedProfileDocument: string
  setSelectedProfileDocument: (value: string) => void
  selectedAccessLevel: string
  setSelectedAccessLevel: (value: string) => void
  selectedRecordDate: Date | undefined
  setSelectedRecordDate: (value: Date) => void
  version: string
  setVersion: (value: string) => void
  retentionPeriod: string
  setRetentionPeriod: (value: string) => void
  ringkasan: string
  setRingkasan: (value: string) => void
}

export default function GantiDokumenForm({
  gantiDokumenData,
  metaDataRequired,
  metaDataAdditional,
  dropdownUnit,
  profileDocument,
  accessLevel,
  selectedUnit,
  setSelectedUnit,
  selectedProfileDocument,
  setSelectedProfileDocument,
  selectedAccessLevel,
  setSelectedAccessLevel,
  selectedRecordDate,
  version,
  setVersion,
  retentionPeriod,
  setRetentionPeriod,
  ringkasan,
  setRingkasan,
}: GantiDokumenFormProps) {
  const profileDokumenOptions = profileDocument.map((item) => item.documentProfile)
  const filePath = gantiDokumenData?.filePath ?? ''
  const folderPath = convertPathFormat(filePath.slice(0, filePath.lastIndexOf('/') + 1))
  // Metadata
  const uploadFormSchema = useMemo(
    () =>
      createUploadFormSchema({
        requiredFields: metaDataRequired,
        additionalFields: metaDataAdditional,
        enforceRequired: true,
        hasTitleFallback: false,
      }),
    [metaDataRequired, metaDataAdditional]
  )
  const form = useForm<UploadFormValues>({
    resolver: zodResolver(uploadFormSchema),
    mode: 'onChange',
    defaultValues: {
      selectedAccessLevel: selectedAccessLevel,
      ringkasan: gantiDokumenData?.recordDescription ?? '',
      savedRecordDate: '',
      requiredMetadataValues: buildMetadataDefaultValues(
        metaDataRequired,
        gantiDokumenData?.metadata ?? {}
      ),
      additionalMetadataValues: buildMetadataDefaultValues(
        metaDataAdditional,
        gantiDokumenData?.metadata ?? {}
      ),
    },
  })

  // Fill form when record or metadata fields load
  useEffect(() => {
    form.reset({
      selectedAccessLevel: form.getValues('selectedAccessLevel'),
      ringkasan: gantiDokumenData?.recordDescription ?? '',
      savedRecordDate: form.getValues('savedRecordDate'),
      requiredMetadataValues: buildMetadataDefaultValues(
        metaDataRequired,
        gantiDokumenData?.metadata ?? {}
      ),
      additionalMetadataValues: buildMetadataDefaultValues(
        metaDataAdditional,
        gantiDokumenData?.metadata ?? {}
      ),
    })
  }, [gantiDokumenData, metaDataRequired, metaDataAdditional, form])

  // Sync access level
  useEffect(() => {
    form.setValue('selectedAccessLevel', selectedAccessLevel, { shouldValidate: true })
  }, [selectedAccessLevel, form])

  // Sync record date (schema needs YYYY-MM-DD string)
  useEffect(() => {
    const dateValue = selectedRecordDate ? formatDateValue(selectedRecordDate) : ''
    form.setValue('savedRecordDate', dateValue, { shouldValidate: true })
  }, [selectedRecordDate, form])
  // Metadata Error
  const requiredMetadataErrors = form.formState.errors.requiredMetadataValues
  const additionalMetadataErrors = form.formState.errors.additionalMetadataValues

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <MainHeading>Ganti Dokumen</MainHeading>
        <Button variant="default-outline" className="gap-2">
          <ReloadIcon />
          <div>Set Semula</div>
        </Button>
      </div>
      <div className="flex flex-col gap-6 text-body-md font-medium font-body text-txt-black-700">
        <div className="flex flex-col gap-3 max-w-[460px]">
          <div className="flex flex-col gap-1.5">
            <div>Lokasi Folder</div>
            {/* rtl + truncate puts the ellipsis at the start, keeping the deepest folder visible */}
            <div dir="rtl" className="truncate text-left font-normal text-txt-black-500">
              <span dir="ltr">{folderPath}</span>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Tooltip>
              <TooltipTrigger className="flex">Pilih Profil Dokumen bagi Unit</TooltipTrigger>
              <TooltipContent>Dokumen akan diluluskan oleh Pelulus Unit ini</TooltipContent>
            </Tooltip>
            <SelectDropdownUnit
              dropdownUnits={dropdownUnit}
              selectedUnit={selectedUnit}
              onUnitChange={setSelectedUnit}
              disabled
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex">Profil Dokumen</div>
            <DropdownWithSearch
              options={profileDokumenOptions}
              value={selectedProfileDocument}
              onValueChange={setSelectedProfileDocument}
              className="w-full font-normal"
              disabled
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex">
              Tarikh Dokumen <div className="text-txt-danger">*</div>
            </div>
            {/* MYDS DatePicker can't be fully disabled, so the locked date shows as a text Input.
                When this becomes editable, switch back to DatePicker below. */}
            <Input
              disabled
              readOnly
              value={
                selectedRecordDate
                  ? formatISODateString(selectedRecordDate.toISOString(), 'ms')
                  : ''
              }
            />
            {/* <DatePicker
              locale="ms"
              formatStr="dd MMMM yyy"
              placeholder="Pilih Tarikh"
              value={selectedRecordDate}
              onValueChange={setSelectedRecordDate}
            /> */}
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex">Tahap Keselamatan</div>
            <SelectDropdownMyds
              accessLevel={accessLevel}
              selectedAccessLevel={selectedAccessLevel}
              setSelectedAccessLevel={setSelectedAccessLevel}
              disabled
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div>Ringkasan (Pilihan)</div>
            <TextArea
              disabled
              readOnly
              value={ringkasan}
              onChange={(event) => setRingkasan(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div>Tempoh Simpanan</div>
            <Input
              disabled
              readOnly
              value={retentionPeriod}
              onChange={(event) => setRetentionPeriod(event.target.value)}
            />
          </div>
        </div>
        {/* Document */}
        <div className="flex flex-col gap-1.5">
          <UploadDocument
            handleFileUploadChange={() => {}}
            handleResetClick={() => {}}
            handleDisabledButton={() => false}
            uploadState={1}
            fileType=".docx,.pdf"
          />
        </div>
        {/* Required Metadata */}
        <div className="flex flex-col gap-3">
          <div className="text-body-md font-semibold font-body text-txt-black-900">Metadata</div>
          {/* Dynamic Metadata required */}
          {metaDataRequired.map((field) => (
            <div className="flex flex-col gap-1.5" key={field.key}>
              <div className="flex">
                {field.title} {field.required && <div className="text-txt-danger">*</div>}
              </div>
              <Controller
                name={`requiredMetadataValues.${field.key}` as const}
                control={form.control}
                render={({ field: metadataField }) => {
                  // MYDS DatePicker can't be fully disabled, so locked dates show as a text Input.
                  // When this becomes editable, switch back to DatePicker (see MuatNaikDokumenForm)
                  // and keep Nama Pewujud (NAMA_PEWUJUD) locked.
                  // const isCreatorField = normalizeMetadataKey(field.key) === 'NAMA_PEWUJUD'
                  return field.type === 'date' ? (
                    <Input
                      disabled
                      readOnly
                      value={formatISODateString(metadataField.value || '', 'ms')}
                    />
                  ) : (
                    // <DatePicker
                    //   locale="ms"
                    //   formatStr="dd MMMM yyy"
                    //   placeholder="Pilih Tarikh"
                    //   value={parseDateValue(metadataField.value || '')}
                    //   onValueChange={(date) => {
                    //     const nextValue = date ? formatDateValue(date) : ''
                    //     metadataField.onChange(nextValue)
                    //   }}
                    // />
                    <Input
                      type="text"
                      value={metadataField.value || ''}
                      onChange={(event) => {
                        metadataField.onChange(event.target.value)
                      }}
                      disabled
                      readOnly
                      // disabled={isCreatorField}
                      // readOnly={isCreatorField}
                    />
                  )
                }}
              />
              {requiredMetadataErrors?.[field.key]?.message && (
                <div className="text-body-sm text-danger-700">
                  {requiredMetadataErrors?.[field.key]?.message}
                </div>
              )}
            </div>
          ))}
        </div>
        {/* Additional Metadata */}
        <div className="flex flex-col gap-3">
          <div className="text-body-md font-semibold font-body text-txt-black-900">
            Metadata Tambahan
          </div>
          {/* Dynamic Metadata additional */}
          {metaDataAdditional.map((field) => (
            <div className="flex flex-col gap-1.5" key={field.key}>
              <div className="flex">
                {field.title} {field.required && <div className="text-txt-danger">*</div>}
              </div>
              <Controller
                name={`additionalMetadataValues.${field.key}` as const}
                control={form.control}
                render={({ field: metadataField }) => {
                  // MYDS DatePicker can't be fully disabled, so locked dates show as a text Input.
                  // When this becomes editable, switch back to DatePicker (see MuatNaikDokumenForm).
                  return field.type === 'date' ? (
                    <Input
                      disabled
                      readOnly
                      value={formatISODateString(metadataField.value || '', 'ms')}
                    />
                  ) : (
                    // <DatePicker
                    //   locale="ms"
                    //   formatStr="dd MMMM yyy"
                    //   placeholder="Pilih Tarikh"
                    //   value={parseDateValue(metadataField.value || '')}
                    //   onValueChange={(date) => {
                    //     const nextValue = date ? formatDateValue(date) : ''
                    //     metadataField.onChange(nextValue)
                    //   }}
                    //   />
                    <Input
                      type="text"
                      value={metadataField.value || ''}
                      onChange={(event) => {
                        metadataField.onChange(event.target.value)
                      }}
                      disabled
                      readOnly
                    />
                  )
                }}
              />
              {additionalMetadataErrors?.[field.key]?.message && (
                <div className="text-body-sm text-danger-700">
                  {additionalMetadataErrors?.[field.key]?.message}
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-1.5">
          <div>Versi</div>
          <Input
            disabled
            readOnly
            value={version}
            onChange={(event) => setVersion(event.target.value)}
          />
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="primary-outline">Simpan Draf</Button>
      </div>
    </>
  )
}
