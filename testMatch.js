import pg from 'pg';
const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function testMatch() {
    try {
        const res = await pool.query(`
      SELECT 
        title,
        similarity(title, 'raaviryala') as title_sim,
        word_similarity('raaviryala', title) as title_word_sim
      FROM news
      WHERE title ILIKE '%Raviryala%'
    `);
        console.log(JSON.stringify(res.rows, null, 2));
    } catch (err) {
        console.error(err);
    } finally {
        await pool.end();
    }
}

testMatch();
