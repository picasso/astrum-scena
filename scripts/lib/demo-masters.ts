import { readFileSync } from 'node:fs'
import path from 'node:path'

import { parse as parseYaml } from 'yaml'

// the committed masters of the demo photos and their parameters (`masters/masters.yaml` of the site):
// the generator crops and cuts them, the metadata writer stamps their EXIF

export const DEMO_MASTERS_DIR = 'masters'
export const DEMO_MASTERS_PARAMS = 'masters/masters.yaml'

export type MasterCrop = { left: number; top: number; width: number; height: number }

export type GpsPoint = { latitude: number; longitude: number }

export type DemoMaster = {
	id: string
	width: number
	height: number
	crop?: MasterCrop
	// local time of the synthetic capture, `YYYY-MM-DDTHH:MM:SS`
	takenAt: string
	gps: GpsPoint
}

export type DemoMasters = {
	maxUpscale: number
	masters: DemoMaster[]
}

export const demoMasterFile = (siteRoot: string, id: string): string =>
	path.join(siteRoot, DEMO_MASTERS_DIR, `${id}.jpg`)

const TAKEN_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

type Raw = Record<string, unknown>

const isRecord = (value: unknown): value is Raw =>
	typeof value === 'object' && value !== null && !Array.isArray(value)

function positiveInteger(value: unknown, label: string): number {
	if (!Number.isSafeInteger(value) || (value as number) < 1)
		throw new Error(`${label} must be a positive integer`)
	return value as number
}

function coordinate(value: unknown, limit: number, label: string): number {
	if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > limit)
		throw new Error(`${label} must be a number within ±${limit}`)
	return value
}

function parseCrop(raw: unknown, label: string): MasterCrop {
	if (!isRecord(raw)) throw new Error(`${label} must be a mapping`)
	const left = raw.left
	const top = raw.top
	if (!Number.isSafeInteger(left) || (left as number) < 0)
		throw new Error(`${label}.left must be a non-negative integer`)
	if (!Number.isSafeInteger(top) || (top as number) < 0)
		throw new Error(`${label}.top must be a non-negative integer`)
	return {
		left: left as number,
		top: top as number,
		width: positiveInteger(raw.width, `${label}.width`),
		height: positiveInteger(raw.height, `${label}.height`),
	}
}

function parseMaster(raw: unknown, index: number): DemoMaster {
	const label = `masters.${index}`
	if (!isRecord(raw)) throw new Error(`${label} must be a mapping`)
	if (typeof raw.id !== 'string' || !ID.test(raw.id))
		throw new Error(`${label}.id must be a kebab-case id`)
	const where = `${label} (${raw.id})`
	if (typeof raw.takenAt !== 'string' || !TAKEN_AT.test(raw.takenAt))
		throw new Error(`${where}.takenAt must be YYYY-MM-DDTHH:MM:SS`)
	if (!isRecord(raw.gps)) throw new Error(`${where}.gps must be a mapping`)
	return {
		id: raw.id,
		width: positiveInteger(raw.width, `${where}.width`),
		height: positiveInteger(raw.height, `${where}.height`),
		...(raw.crop === undefined ? {} : { crop: parseCrop(raw.crop, `${where}.crop`) }),
		takenAt: raw.takenAt,
		gps: {
			latitude: coordinate(raw.gps.latitude, 90, `${where}.gps.latitude`),
			longitude: coordinate(raw.gps.longitude, 180, `${where}.gps.longitude`),
		},
	}
}

export function parseDemoMasters(raw: unknown, file = DEMO_MASTERS_PARAMS): DemoMasters {
	try {
		if (!isRecord(raw)) throw new Error('must be a mapping')
		const { maxUpscale, masters } = raw
		if (typeof maxUpscale !== 'number' || !Number.isFinite(maxUpscale) || maxUpscale < 1)
			throw new Error('maxUpscale must be a number of at least 1')
		if (!Array.isArray(masters) || masters.length === 0)
			throw new Error('masters must be a non-empty list')
		const parsed = masters.map(parseMaster)
		const seen = new Set<string>()
		for (const master of parsed) {
			if (seen.has(master.id)) throw new Error(`master "${master.id}" repeats`)
			seen.add(master.id)
		}
		return { maxUpscale, masters: parsed }
	} catch (error) {
		throw new Error(`${file}: ${(error as Error).message}`)
	}
}

export function loadDemoMasters(siteRoot: string): DemoMasters {
	const file = path.join(siteRoot, DEMO_MASTERS_PARAMS)
	return parseDemoMasters(parseYaml(readFileSync(file, 'utf8')), file)
}

// the frame the ladder is cut from: the crop, else the whole master
export const frameSize = (master: DemoMaster): { width: number; height: number } =>
	master.crop ?? { width: master.width, height: master.height }

// EXIF `DateTimeOriginal` of a `takenAt`
export const exifDateTime = (takenAt: string): string =>
	takenAt.replace('T', ' ').replace(/^(\d{4})-(\d{2})-(\d{2})/, '$1:$2:$3')
