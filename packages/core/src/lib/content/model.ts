import type { CourseData } from '../../modules/courses/schema.ts'
import type {
	AlbumData,
	ArticleData,
	Category,
	DimensionValue,
	PageData,
	PhotoData,
	Place,
	Tag,
} from './schemas.ts'

// an entry of a content collection: its id and its validated data
export type ContentEntry<T> = {
	id: string
	data: T
}

// every collection and taxonomy dictionary of a site, as read from its files, for validation
export type ContentSnapshot = {
	albums: ContentEntry<AlbumData>[]
	photos: ContentEntry<PhotoData>[]
	articles: ContentEntry<ArticleData>[]
	pages: ContentEntry<PageData>[]
	// the courses module's collection, empty while the site does not enable it
	courses: ContentEntry<CourseData>[]
	categories: Category[]
	places: Place[]
	tags: Tag[]
	// the dictionary of each dimension of `content.taxonomy.dimensions`, by its id
	dimensions: Record<string, DimensionValue[]>
}
