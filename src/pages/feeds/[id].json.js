import data from '../../data/posts.json';
import { getBlogEntries } from '../../lib/blogs.js';

export function getStaticPaths() {
  const blogs = getBlogEntries(data);
  const itemsByFeed = new Map(
    data.posts.map((post) => [post.feedUrl, Array.isArray(post.items) ? post.items : []])
  );

  return blogs.map((blog) => ({
    params: { id: blog.id },
    props: {
      blog: {
        title: blog.title,
        siteUrl: blog.siteUrl,
        feedUrl: blog.feedUrl,
      },
      items: itemsByFeed.get(blog.feedUrl) || [],
    },
  }));
}

export function GET({ props }) {
  return new Response(
    JSON.stringify({
      generatedAt: data.generatedAt,
      blog: props.blog,
      items: props.items,
    }),
    {
      headers: {
        'content-type': 'application/json; charset=utf-8',
      },
    }
  );
}
