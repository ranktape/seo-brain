/** What a page says about itself. React puts these into the head. */
export default function Head({ title, description, path }: { title: string; description: string; path: string }) {
  return (
    <>
      <title>{`${title} | Potter's Lane`}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={`https://potterslane.example${path}`} />
    </>
  );
}
