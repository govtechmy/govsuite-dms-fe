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

interface GantiDokumenFormProps {
  dropdownUnit: DropdownUnit[]
  profileDocument: ProfileDocument[]
  accessLevel: AccessLevel[]
  selectedUnit: string
  setSelectedUnit: (value: string) => void
  selectedProfileDocument: string
  setSelectedProfileDocument: (value: string) => void
  selectedAccessLevel: string
  setSelectedAccessLevel: (value: string) => void
}

export default function GantiDokumenForm({
  dropdownUnit,
  profileDocument,
  accessLevel,
  selectedUnit,
  setSelectedUnit,
  selectedProfileDocument,
  setSelectedProfileDocument,
  selectedAccessLevel,
  setSelectedAccessLevel,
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
      <div className="flex flex-col gap-3 text-body-md font-medium font-body text-txt-black-700 max-w-[460px]">
        <div className="flex flex-col gap-1.5">
          <div className="flex">
            Lokasi Folder <div className="text-txt-danger">*</div>
          </div>
          <ModalLokasiFolder selectedPath="PEJABAT SUB" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Tooltip>
            <TooltipTrigger className="flex">
              Pilih Profil Dokumen bagi Unit <div className="text-txt-danger">*</div>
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
            defaultValue={new Date()}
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
          <TextArea defaultValue="Surat makluman berkenaan pelaksanaan sistem pengurusan dokumen." />
        </div>
        <div className="flex flex-col gap-1.5">
          <div>Tempoh Simpanan</div>
          <Input disabled readOnly value="7 Tahun" />
        </div>
      </div>
      <UploadDocument
        handleFileUploadChange={() => {}}
        handleResetClick={() => {}}
        handleDisabledButton={() => false}
        uploadState={1}
        fileType=".docx,.pdf"
      />
      <div className="flex flex-col gap-3 text-body-md font-medium text-txt-black-700">
        <div className="text-body-md font-semibold font-body text-txt-black-900">Metadata</div>
        <div className="flex flex-col gap-1.5">
          <div className="flex">
            Tajuk <div className="text-txt-danger">*</div>
          </div>
          <Input type="text" defaultValue="Surat Makluman Pelaksanaan Sistem" />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <div>Versi</div>
        <Input disabled readOnly value="Versi : 1.0" />
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="primary-outline">Simpan Draf</Button>
      </div>
    </>
  )
}
