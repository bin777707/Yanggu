package app.aether.parsers.model

import app.aether.parsers.InternalParsersApi
import java.util.*

public data class MangaListFilterOptions @InternalParsersApi constructor(

	/**
	 * Available tags (genres)
	 */
	public val availableTags: Set<MangaTag> = emptySet(),

	/**
	 * Supported [MangaState] variants for filtering. May be empty.
	 *
	 * For better performance use [EnumSet] for more than one item.
	 */
	public val availableStates: Set<MangaState> = emptySet(),

	/**
	 * Supported [ContentRating] variants for filtering. May be empty.
	 *
	 * For better performance use [EnumSet] for more than one item.
	 */
	public val availableContentRating: Set<ContentRating> = emptySet(),

	/**
	 * Supported [ContentType] variants for filtering. May be empty.
	 *
	 * For better performance use [EnumSet] for more than one item.
	 */
	public val availableContentTypes: Set<ContentType> = emptySet(),

	/**
	 * Supported [Demographic] variants for filtering. May be empty.
	 *
	 * For better performance use [EnumSet] for more than one item.
	 */
	public val availableDemographics: Set<Demographic> = emptySet(),

	/**
	 * Supported content locales for multilingual sources
	 */
	public val availableLocales: Set<Locale> = emptySet(),

	/**
	 * Titles of [availableTags] that represent a free-text source filter
	 * (e.g. "Tags", "Description"). Selecting one prompts for a value; the
	 * applied tag title becomes "Name: Value".
	 */
	public val editableTagNames: Set<String> = emptySet(),
)
