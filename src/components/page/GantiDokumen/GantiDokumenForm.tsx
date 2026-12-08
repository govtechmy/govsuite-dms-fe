import { Button } from '@govtechmy/myds-react/button'
import { ReloadIcon } from '@govtechmy/myds-react/icon'
import { Input } from '@govtechmy/myds-react/input'
import { DatePicker } from '@govtechmy/myds-react/date-picker'
import { TextArea } from '@govtechmy/myds-react/textarea'
import { Tooltip, TooltipTrigger, TooltipContent } from '@govtechmy/myds-react/tooltip'
import MainHeading from '@/components/layout/MainHeading'
import ModalLokasiFolder from '@/components/page/MuatNaik/ModalLokasiFolder'
import SelectDropdownUnit from '@/components/page/MuatNaik/SelectDropdownUnit'
import DropdownWithSearch from '@/components/shared/DropdownWithSearch'
import SelectDropdownMyds from '@/components/shared/SelectDropdownMyds'
import UploadDocument from '@/components/shared/UploadDocument'
import type { AccessLevel, DropdownUnit, ProfileDocument } from '@/services/dropdown.svc'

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
}

export default function GantiDokumenForm({
  gantiDokumenData,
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
  setSelectedRecordDate,
}: GantiDokumenFormProps) {
  const profileDokumenOptions = profileDocument.map((item) => item.documentProfile)
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <MainHeading>Ganti Dokumen</MainHeading>
        <Button variant="default-outline" className="gap-2">
          <ReloadIcon />
          <div>Set Semula</div>
        </Button>
      </div>
      <div className="flex flex-col gap-6 text-body-md font-medium font-body text-txt-black-700 max-w-[460px]">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex">
              Lokasi Folder <div className="text-txt-danger">*</div>
            </div>
            <ModalLokasiFolder selectedPath="PEJABAT SUB" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Tooltip>
              <TooltipTrigger className="flex">
                Unit <div className="text-txt-danger">*</div>
              </TooltipTrigger>
              <TooltipContent>Dokumen akan diluluskan oleh Pelulus Unit ini</TooltipContent>
            </Tooltip>
            <SelectDropdownUnit
              dropdownUnits={dropdownUnit}
              selectedUnit={selectedUnit}
              onUnitChange={setSelectedUnit}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex">
              Profil Dokumen <div className="text-txt-danger">*</div>
            </div>
            <DropdownWithSearch
              options={profileDokumenOptions}
              value={selectedProfileDocument}
              onValueChange={setSelectedProfileDocument}
              className="w-full font-normal"
              disabled={!selectedUnit}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex">
              Tarikh Dokumen <div className="text-txt-danger">*</div>
            </div>
            <DatePicker
              locale="ms"
              formatStr="dd MMMM yyy"
              placeholder="Pilih Tarikh"
              value={selectedRecordDate}
              onValueChange={setSelectedRecordDate}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex">
              Tahap Keselamatan <div className="text-txt-danger">*</div>
            </div>
            <SelectDropdownMyds
              accessLevel={accessLevel}
              selectedAccessLevel={selectedAccessLevel}
              setSelectedAccessLevel={setSelectedAccessLevel}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div>Ringkasan (Pilihan)</div>
            <TextArea value={gantiDokumenData?.recordDescription ?? ''} />
          </div>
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
          <div className="text-body-md font-semibold font-body text-txt-black-900">
            Dublin Core (Metadata)
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex">
              Tajuk <div className="text-txt-danger">*</div>
            </div>
            <Input type="text" value={gantiDokumenData?.title ?? ''} />
          </div>
        </div>
        {/* Additional Metadata */}
        <div className="flex flex-col gap-3">
          <div className="text-body-md font-semibold font-body text-txt-black-900">
            Metadata Tambahan (Repositori)
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex">
              Tajuk <div className="text-txt-danger">*</div>
            </div>
            <Input type="text" value={gantiDokumenData?.title ?? ''} />
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <div>Tempoh Simpanan</div>
        <Input disabled readOnly value={gantiDokumenData?.retentionPeriod ?? ''} />
      </div>
      <div className="flex flex-col gap-1.5">
        <div>Versi</div>
        <Input disabled readOnly value={gantiDokumenData?.version ?? ''} />
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="primary-outline">Simpan Draf</Button>
      </div>
    </>
  )
}
