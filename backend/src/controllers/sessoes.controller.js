const pool = require('../config/database');

const TZ = 'America/Sao_Paulo';
const TODAY_BR = `(NOW() AT TIME ZONE '${TZ}')::date`;
const DATA_LOCAL = `(data_inicio AT TIME ZONE 'UTC' AT TIME ZONE '${TZ}')`;
const WEEK_START = `DATE_TRUNC('week', ${TODAY_BR})`;
const MONTH_START = `DATE_TRUNC('month', ${TODAY_BR})`;

exports.getAll = async (req, res) => {
  try {
    const { materia_id, data_inicio, data_fim, limit = 50 } = req.query;
    let query = `SELECT s.*, m.nome as materia_nome, m.cor as materia_cor, a.nome as assunto_nome
      FROM sessoes_estudo s
      LEFT JOIN materias m ON s.materia_id = m.id
      LEFT JOIN assuntos a ON s.assunto_id = a.id
      WHERE s.user_id = $1`;
    const params = [req.userId];
    let paramCount = 1;

    if (materia_id) { paramCount++; query += ` AND s.materia_id = $${paramCount}`; params.push(materia_id); }
    if (data_inicio) { paramCount++; query += ` AND s.data_inicio >= $${paramCount}`; params.push(data_inicio); }
    if (data_fim) { paramCount++; query += ` AND s.data_inicio <= $${paramCount}`; params.push(data_fim); }

    query += ` ORDER BY s.data_inicio DESC LIMIT $${paramCount + 1}`;
    params.push(limit);

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar sessões' });
  }
};

exports.create = async (req, res) => {
  try {
    const { materia_id, conteudo_id, assunto_id, tecnica, duracao_minutos, data_inicio, data_fim, notas } = req.body;
    const result = await pool.query(
      `INSERT INTO sessoes_estudo (user_id, materia_id, conteudo_id, assunto_id, tecnica, duracao_minutos, data_inicio, data_fim, notas)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [req.userId, materia_id, conteudo_id || null, assunto_id || null, tecnica, duracao_minutos, data_inicio, data_fim, notas]
    );

    const sessao = result.rows[0];

    // Award XP: 10 XP per 30 min
    const xp = Math.floor(duracao_minutos / 30) * 10 + (duracao_minutos >= 15 ? 5 : 0);
    if (xp > 0) {
      await pool.query('UPDATE users SET xp = xp + $1 WHERE id = $2', [xp, req.userId]);
      await pool.query(
        "INSERT INTO gamificacao_log (user_id, tipo, descricao, xp_ganho) VALUES ($1, 'estudo', $2, $3)",
        [req.userId, `Estudou ${duracao_minutos} min de ${tecnica}`, xp]
      );
    }

    // Update streak — usa data do Brasil para não quebrar streak por causa do UTC
    await pool.query(
      `UPDATE users SET
        streak = CASE
          WHEN last_study_date = ${TODAY_BR} - 1 THEN streak + 1
          WHEN last_study_date = ${TODAY_BR} THEN streak
          ELSE 1
        END,
        last_study_date = ${TODAY_BR},
        level = GREATEST(1, FLOOR((xp + $1) / 100) + 1)
      WHERE id = $2`,
      [xp, req.userId]
    );

    // Se técnica é "Revisão Espaçada" → dá check nas revisões pendentes desta matéria
    // Caso contrário → agenda novas revisões espaçadas normalmente
    let revisoes_concluidas = 0;

    if (tecnica === 'Revisão Espaçada') {
      // Completa revisões pendentes (vencidas ou de hoje) para esta matéria
      const completar = await pool.query(
        `UPDATE revisoes SET concluida = true
         WHERE user_id = $1 AND materia_id = $2
           AND concluida = false AND data_revisao <= ${TODAY_BR}
         RETURNING id`,
        [req.userId, materia_id]
      );
      revisoes_concluidas = completar.rowCount;

      // +5 XP por revisão concluída (mesmo que o complete individual faz)
      if (revisoes_concluidas > 0) {
        const xpRevisoes = revisoes_concluidas * 5;
        await pool.query('UPDATE users SET xp = xp + $1 WHERE id = $2', [xpRevisoes, req.userId]);
        await pool.query(
          "INSERT INTO gamificacao_log (user_id, tipo, descricao, xp_ganho) VALUES ($1, 'revisao', $2, $3)",
          [req.userId, `Revisão concluída de ${revisoes_concluidas} item(ns) via cronômetro`, xpRevisoes]
        );
      }
    } else {
      // Agendar revisões espaçadas (24h, 7d, 30d, 90d)
      const intervalDays = [1, 7, 30, 90];
      const tipos = ['24h', '7d', '30d', '90d'];
      for (let i = 0; i < intervalDays.length; i++) {
        await pool.query(
          `INSERT INTO revisoes (user_id, materia_id, conteudo_id, assunto_id, sessao_id, tipo, data_revisao)
           VALUES ($1, $2, $3, $4, $5, $6, ${TODAY_BR} + $7::int)`,
          [req.userId, materia_id, conteudo_id || null, assunto_id || null, sessao.id, tipos[i], intervalDays[i]]
        );
      }
    }

    res.status(201).json({ ...sessao, xp_ganho: xp, revisoes_concluidas });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao registrar sessão' });
  }
};

const calcXp = (minutos) => Math.floor(minutos / 30) * 10 + (minutos >= 15 ? 5 : 0);

exports.getStats = async (req, res) => {
  try {
    const today = await pool.query(
      `SELECT COALESCE(SUM(duracao_minutos), 0) as minutos FROM sessoes_estudo WHERE user_id = $1 AND ${DATA_LOCAL}::date = ${TODAY_BR}`,
      [req.userId]
    );
    const week = await pool.query(
      `SELECT COALESCE(SUM(duracao_minutos), 0) as minutos FROM sessoes_estudo WHERE user_id = $1 AND ${DATA_LOCAL} >= ${WEEK_START}`,
      [req.userId]
    );
    const month = await pool.query(
      `SELECT COALESCE(SUM(duracao_minutos), 0) as minutos FROM sessoes_estudo WHERE user_id = $1 AND ${DATA_LOCAL} >= ${MONTH_START}`,
      [req.userId]
    );

    res.json({
      hoje_minutos: parseInt(today.rows[0].minutos),
      semana_minutos: parseInt(week.rows[0].minutos),
      mes_minutos: parseInt(month.rows[0].minutos)
    });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar estatísticas' });
  }
};

exports.update = async (req, res) => {
  try {
    const existingRes = await pool.query(
      'SELECT * FROM sessoes_estudo WHERE id = $1 AND user_id = $2',
      [req.params.id, req.userId]
    );
    if (!existingRes.rows.length) {
      return res.status(404).json({ error: 'Sessão não encontrada' });
    }
    const existing = existingRes.rows[0];

    const {
      materia_id,
      conteudo_id,
      assunto_id,
      tecnica,
      duracao_minutos,
      data_inicio,
      data_fim,
      notas,
    } = req.body;

    let nextDuracao = existing.duracao_minutos;
    if (duracao_minutos !== undefined) {
      const parsed = parseInt(duracao_minutos, 10);
      if (!Number.isFinite(parsed) || parsed < 1) {
        return res.status(400).json({ error: 'Duração deve ser de pelo menos 1 minuto' });
      }
      nextDuracao = parsed;
    }

    let nextMateriaId = existing.materia_id;
    if (materia_id !== undefined) {
      if (materia_id === null || materia_id === '') {
        return res.status(400).json({ error: 'Matéria é obrigatória' });
      }
      const matRes = await pool.query(
        'SELECT id FROM materias WHERE id = $1 AND user_id = $2',
        [materia_id, req.userId]
      );
      if (!matRes.rows.length) {
        return res.status(404).json({ error: 'Matéria não encontrada' });
      }
      nextMateriaId = matRes.rows[0].id;
    }

    const nextConteudoId = conteudo_id !== undefined ? (conteudo_id || null) : existing.conteudo_id;
    const nextAssuntoId = assunto_id !== undefined ? (assunto_id || null) : existing.assunto_id;
    const nextTecnica = tecnica !== undefined ? (tecnica || null) : existing.tecnica;
    const nextNotas = notas !== undefined ? notas : existing.notas;

    let nextDataInicio = existing.data_inicio;
    if (data_inicio !== undefined && data_inicio !== null) {
      const parsedStart = new Date(data_inicio);
      if (Number.isNaN(parsedStart.getTime())) {
        return res.status(400).json({ error: 'Data de início inválida' });
      }
      nextDataInicio = parsedStart.toISOString();
    }

    let nextDataFim = existing.data_fim;
    if (data_fim !== undefined && data_fim !== null) {
      const parsedEnd = new Date(data_fim);
      if (Number.isNaN(parsedEnd.getTime())) {
        return res.status(400).json({ error: 'Data de término inválida' });
      }
      nextDataFim = parsedEnd.toISOString();
    } else if (duracao_minutos !== undefined || data_inicio !== undefined) {
      const baseStart = new Date(nextDataInicio);
      if (!Number.isNaN(baseStart.getTime())) {
        nextDataFim = new Date(baseStart.getTime() + nextDuracao * 60 * 1000).toISOString();
      }
    }

    const updatedRes = await pool.query(
      `UPDATE sessoes_estudo
       SET materia_id = $1,
           conteudo_id = $2,
           assunto_id = $3,
           tecnica = $4,
           duracao_minutos = $5,
           data_inicio = $6,
           data_fim = $7,
           notas = $8
       WHERE id = $9 AND user_id = $10
       RETURNING *`,
      [
        nextMateriaId,
        nextConteudoId,
        nextAssuntoId,
        nextTecnica,
        nextDuracao,
        nextDataInicio,
        nextDataFim,
        nextNotas,
        req.params.id,
        req.userId,
      ]
    );

    const xpDiff = calcXp(nextDuracao) - calcXp(existing.duracao_minutos);
    if (xpDiff !== 0) {
      await pool.query(
        `UPDATE users
         SET xp = GREATEST(0, xp + $1),
             level = GREATEST(1, FLOOR(GREATEST(0, xp + $1) / 100) + 1)
         WHERE id = $2`,
        [xpDiff, req.userId]
      );
    }

    if (
      nextMateriaId !== existing.materia_id ||
      nextConteudoId !== existing.conteudo_id ||
      nextAssuntoId !== existing.assunto_id
    ) {
      await pool.query(
        `UPDATE revisoes
         SET materia_id = $1, conteudo_id = $2, assunto_id = $3
         WHERE sessao_id = $4 AND user_id = $5`,
        [nextMateriaId, nextConteudoId, nextAssuntoId, req.params.id, req.userId]
      );
    }

    const detailRes = await pool.query(
      `SELECT s.*, m.nome as materia_nome, m.cor as materia_cor,
              c.titulo as conteudo_titulo, a.nome as assunto_nome,
              TO_CHAR(${DATA_LOCAL}, 'YYYY-MM-DD') as data_local_date,
              TO_CHAR(${DATA_LOCAL}, 'HH24:MI') as data_local_time
       FROM sessoes_estudo s
       LEFT JOIN materias m ON s.materia_id = m.id
       LEFT JOIN conteudos c ON s.conteudo_id = c.id
       LEFT JOIN assuntos a ON s.assunto_id = a.id
       WHERE s.id = $1 AND s.user_id = $2`,
      [updatedRes.rows[0].id, req.userId]
    );

    res.json({ ...(detailRes.rows[0] || updatedRes.rows[0]), xp_diff: xpDiff });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao atualizar sessão' });
  }
};

exports.delete = async (req, res) => {
  try {
    const deleted = await pool.query(
      'DELETE FROM sessoes_estudo WHERE id = $1 AND user_id = $2 RETURNING duracao_minutos',
      [req.params.id, req.userId]
    );
    if (!deleted.rows.length) {
      return res.status(404).json({ error: 'Sessão não encontrada' });
    }
    const xpRemoved = calcXp(deleted.rows[0].duracao_minutos);
    if (xpRemoved > 0) {
      await pool.query(
        `UPDATE users
         SET xp = GREATEST(0, xp - $1),
             level = GREATEST(1, FLOOR(GREATEST(0, xp - $1) / 100) + 1)
         WHERE id = $2`,
        [xpRemoved, req.userId]
      );
    }
    res.json({ message: 'Sessão removida', xp_diff: -xpRemoved });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao remover sessão' });
  }
};
