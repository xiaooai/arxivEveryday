CREATE TABLE `personal_recommendations` (
	`date` text NOT NULL,
	`arxiv_id` text NOT NULL,
	`title` text NOT NULL,
	`note` text NOT NULL,
	`score` real,
	PRIMARY KEY(`date`, `arxiv_id`)
);
